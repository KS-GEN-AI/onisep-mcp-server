#!/usr/bin/env node

import axios, { AxiosRequestConfig } from 'axios';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

/**
 * ONISEP MCP SERVER - Educational Data API
 *
 * This server provides access to French educational data through the ONISEP Open Data API.
 * It offers comprehensive information about:
 *
 * 1. TRAINING PROGRAMS: BTS, DUT, licences, masters, doctorates, professional certifications
 * 2. EDUCATIONAL INSTITUTIONS: Schools, universities, training centers, apprenticeships
 * 3. PROGRAM DETAILS: Duration, costs, admission requirements, curriculum, career prospects
 * 4. INSTITUTION INFO: Addresses, contacts, facilities, accessibility, accommodation options
 *
 * KEY DATASET CODES:
 * - "605344579a7d7": National higher education programs (28,000+ records)
 * - "5fa4308053aa1": Auvergne-Rhône-Alpes training programs
 * - Regional datasets: Search with list_catalogs for specific regions
 *
 * COMMON USE CASES:
 * - Find specific training programs (e.g., "BTS commerce international")
 * - Locate schools in a city (e.g., all schools in Lyon)
 * - Compare programs by type, cost, or location
 * - Get detailed program information including admission requirements
 *
 * API LIMITS:
 * - Non-authenticated: Very limited quota (for testing)
 * - Authenticated: Higher quotas based on account
 * - Max 1000 results per request (use pagination for more)
 *
 * Configure Onisep API credentials and URL.
 * Authentication is handled transparently - user can optionally set environment variables
 * for authenticated access (higher quotas), otherwise uses non-authenticated mode (limited for testing).
 */
const ONISEP_BASE_URL = 'https://api.opendata.onisep.fr/api/1.0';
const ONISEP_EMAIL = process.env.ONISEP_EMAIL;
const ONISEP_PASSWORD = process.env.ONISEP_PASSWORD;
const ONISEP_APPLICATION_ID = process.env.ONISEP_APPLICATION_ID;

// Token management
let authToken: string | null = null;
let tokenExpiry: Date | null = null;

/**
 * Create an MCP server to handle Onisep Open Data API queries.
 */
const server = new Server(
  {
    name: 'Onisep Open Data MCP Server',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  },
);

/**
 * Authenticate with Onisep API and get a token.
 * Uses environment variables ONISEP_EMAIL and ONISEP_PASSWORD if available,
 * otherwise returns null for non-authenticated requests (limited quota for testing).
 */
async function authenticate(): Promise<string | null> {
  try {
    // Check if we have a valid token
    if (authToken && tokenExpiry && tokenExpiry > new Date()) {
      return authToken;
    }

    // Check if credentials are provided via environment variables
    if (
      ONISEP_EMAIL &&
      ONISEP_PASSWORD &&
      ONISEP_EMAIL.trim() &&
      ONISEP_PASSWORD.trim()
    ) {
      const response = await axios.post(
        `${ONISEP_BASE_URL}/login`,
        {
          email: ONISEP_EMAIL,
          password: ONISEP_PASSWORD,
        },
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
        },
      );

      if (response.data.token) {
        authToken = response.data.token;
        // Token expires in 24 hours according to API docs
        tokenExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
        return authToken;
      }
    }

    // If no environment variables or empty credentials, return null for non-authenticated requests (limited quota for testing)
    return null;
  } catch (error: any) {
    // If authentication fails, fall back to non-authenticated mode instead of throwing
    console.warn(
      'Authentication failed, falling back to non-authenticated mode:',
      error.message,
    );
    authToken = null;
    tokenExpiry = null;
    return null;
  }
}

/**
 * Get authentication headers for Onisep API requests.
 */
async function getAuthHeaders(): Promise<AxiosRequestConfig<any>> {
  const token = await authenticate();
  const headers: any = {
    'Content-Type': 'application/json',
  };

  // Only add Application-ID header if provided via environment variable
  if (ONISEP_APPLICATION_ID) {
    headers['Application-ID'] = ONISEP_APPLICATION_ID;
  }

  // Only add Authorization header if we have a token
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  return {
    headers,
  };
}

/**
 * Helper function to truncate long field values to prevent context overflow.
 * @param obj - Object to filter
 * @param maxLength - Maximum length for string fields
 * @returns Filtered object with truncated long fields
 */
function filterLongFields(obj: any, maxLength: number = 500): any {
  if (obj === null || obj === undefined) return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => filterLongFields(item, maxLength));
  }

  if (typeof obj === 'object') {
    const filtered: any = {};
    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === 'string' && value.length > maxLength) {
        filtered[key] = value.substring(0, maxLength) + '... [TRUNCATED]';
        filtered[`${key}_original_length`] = value.length;
      } else {
        filtered[key] = filterLongFields(value, maxLength);
      }
    }
    return filtered;
  }

  return obj;
}

/**
 * Helper function to truncate results and add warning message.
 * @param data - Response data from API
 * @param maxResults - Maximum number of results to return
 * @param itemsField - Field name containing the array of items
 * @param totalField - Field name containing the total count
 * @param warningMessage - Custom warning message
 * @returns Modified data with truncation and warning if needed
 */
function applyTruncation(
  data: any,
  maxResults: number,
  itemsField: string,
  totalField: string = 'total',
  warningMessage?: string,
): any {
  const defaultWarning = `Results truncated at ${maxResults} items. Please refine your query to get more specific results.`;

  if (data[totalField] > maxResults && data[itemsField]) {
    const warning =
      warningMessage ||
      defaultWarning
        .replace('${maxResults}', maxResults.toString())
        .replace('${total}', data[totalField].toString());
    data._warning = warning;
    data[itemsField] = data[itemsField].slice(0, maxResults);
  }
  return data;
}

/**
 * Handler for listing available tools.
 * Provides tools to interact with Onisep Open Data API.
 */
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'list_catalogs',
        description:
          'List all available datasets/catalogs from Onisep Open Data API containing educational data (training programs, schools, certifications). METHODOLOGY: Use this tool FIRST to discover available datasets. Search by keywords like "formation", "BTS", "lycee", "apprentissage", or region names. Look for datasets with high record counts and appropriate geographic coverage (national for broad searches, regional for local searches).',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description:
                'Search query to filter datasets by name or description (e.g., "formation", "BTS", "lycee", "apprentissage", region names)',
            },
            from: {
              type: 'integer',
              description:
                'Index of the first result to return (pagination, starts at 0)',
              default: 0,
            },
            size: {
              type: 'integer',
              description:
                'Maximum number of results to return (max 1000, default: 10)',
              default: 10,
            },
            sort: {
              type: 'string',
              description:
                'Field to sort by (e.g., "name", "-name" for descending, "createdAt", "-createdAt")',
            },
          },
        },
      },
      {
        name: 'get_dataset_info',
        description:
          'Get detailed metadata and schema information about a specific dataset including field descriptions, data types, geographic coverage, update frequency, and record counts. METHODOLOGY: Use this tool SECOND after finding a promising dataset in list_catalogs. Check the record count (higher = more data), geographic coverage (national vs regional), and field descriptions to understand what types of data are available before searching.',
        inputSchema: {
          type: 'object',
          properties: {
            dataset_code: {
              type: 'string',
              description:
                'The unique code of the dataset (e.g., "5fa4308053aa1" for Auvergne-Rhône-Alpes training programs, "605344579a7d7" for national higher education programs)',
            },
          },
          required: ['dataset_code'],
        },
      },
      {
        name: 'search_dataset',
        description:
          'Search for educational programs, schools, or certifications within a specific dataset. METHODOLOGY: Use this tool THIRD after selecting the right dataset. For training programs: use query="BTS commerce", query="ingenieur", etc. For location: use facets={"ens_commune": "Lyon"}, facets={"ens_region": "Ile-de-France"}. For school type: use facets={"ens_statut": "public"}. For education level: use facets={"for_niveau_de_sortie": "bac + 2"}. Always start with broad searches then refine with facets. Returns detailed information including program names, school addresses, contact details, costs, and admission requirements.',
        inputSchema: {
          type: 'object',
          properties: {
            dataset_code: {
              type: 'string',
              description:
                'The dataset code to search in (e.g., "605344579a7d7" for national higher education, "5fa4308053aa1" for Auvergne-Rhône-Alpes)',
            },
            query: {
              type: 'string',
              description:
                'Search terms (e.g., "BTS commerce", "ingenieur informatique", "medecine", "lycee paris", school names, program codes)',
            },
            from: {
              type: 'integer',
              description:
                'Index of the first result to return (pagination, starts at 0)',
              default: 0,
            },
            size: {
              type: 'integer',
              description:
                'Maximum number of results to return (max 1000, default: 10). Use larger values for comprehensive searches.',
              default: 10,
            },
            sort: {
              type: 'string',
              description:
                'Field to sort by (e.g., "name", "-name" for descending, "createdAt", "-createdAt")',
            },
            facets: {
              type: 'object',
              description:
                'Advanced filters as key-value pairs. Common filters: {"ens_region": "Ile-de-France"}, {"ens_departement": "Rhône"}, {"ens_commune": "Lyon"}, {"for_type": "brevet de technicien supérieur"}, {"ens_statut": "public"}',
            },
          },
          required: ['dataset_code'],
        },
      },
      {
        name: 'list_licenses',
        description:
          'List all available data licenses used by Onisep Open Data API. Useful for understanding data usage rights and legal constraints when using the retrieved information. Most Onisep data uses ODBL (Open Database License) or standard open licenses.',
        inputSchema: {
          type: 'object',
          properties: {
            sort: {
              type: 'string',
              description:
                'Field to sort by (e.g., "title", "-title" for descending, "createdAt")',
            },
          },
        },
      },
      {
        name: 'get_license_info',
        description:
          'Get detailed information about a specific data license including terms of use, attribution requirements, and legal constraints. Essential when using Onisep data in applications to ensure compliance with licensing terms.',
        inputSchema: {
          type: 'object',
          properties: {
            license_id: {
              type: 'string',
              description:
                'The unique identifier of the license (e.g., "licence-odbl", "licence-ouverte")',
            },
          },
          required: ['license_id'],
        },
      },
      {
        name: 'get_catalog_detail',
        description:
          'Get comprehensive metadata and complete field descriptions for a specific dataset, including detailed schema information, data types, validation rules, and complete field documentation. Similar to get_dataset_info but returns more detailed technical information. Use include_long_fields=true to get complete field descriptions at the cost of slower performance.',
        inputSchema: {
          type: 'object',
          properties: {
            dataset_code: {
              type: 'string',
              description:
                'The unique code of the dataset/catalog (e.g., "605344579a7d7" for national higher education programs)',
            },
            include_long_fields: {
              type: 'boolean',
              description:
                'Whether to include complete long text field descriptions (default: false for better performance). Set to true only when you need detailed field documentation.',
              default: false,
            },
          },
          required: ['dataset_code'],
        },
      },
    ],
  };
});

/**
 * SEARCH METHODOLOGY FOR ONISEP DATA:
 *
 * STEP 1 - DISCOVER DATASETS:
 * Use list_catalogs with query="formation" to find relevant datasets
 * Look for: high record counts, appropriate geographic coverage, recent updates
 * National datasets (France coverage) usually have more comprehensive data than regional ones
 *
 * STEP 2 - UNDERSTAND DATA STRUCTURE:
 * Use get_dataset_info on promising datasets to see available fields and data types
 * Check field descriptions to understand what data is searchable
 * Verify record count and geographic coverage matches your needs
 *
 * STEP 3 - SEARCH AND REFINE:
 * - ens_commune: City name (e.g., "Lyon", "Paris")
 * - ens_departement: Department name (e.g., "Rhône", "Nord")
 * - ens_region: Region name (e.g., "Auvergne-Rhône-Alpes", "Ile-de-France")
 * - ens_statut: School status ("public", "privé", "privé sous contrat")
 * - formation_for_libelle: Program name (e.g., "BTS commerce international")
 * - for_type: Program type ("brevet de technicien supérieur", "licence", "master")
 * - for_niveau_de_sortie: Education level ("bac + 2", "bac + 3", "bac + 5")
 *
 * Example Usage Patterns:
 * 1. Find BTS programs in Lyon: search_dataset with query="BTS", facets={"ens_commune": "Lyon"}
 * 2. Find engineering schools: search_dataset with query="ingenieur", facets={"ens_statut": "public"}
 * 3. Find medical programs: search_dataset with query="medecine", size=50
 * 4. Explore available data: list_catalogs with query="formation" to find relevant datasets
 *
 * List all available datasets/catalogs from Onisep API.
 * @param query - Search query to filter datasets (e.g., "formation", "BTS", region names)
 * @param from - Starting index for pagination (default: 0)
 * @param size - Maximum number of results to return (default: 10, max: 1000)
 * @param sort - Field to sort by (e.g., "name", "-name", "createdAt")
 * @returns {Promise<any>} Array of dataset objects with metadata
 */
async function listCatalogs(
  query?: string,
  from: number = 0,
  size: number = 10,
  sort?: string,
): Promise<any> {
  try {
    const MAX_RESULTS = 1000; // API limit
    const actualSize = Math.min(size, MAX_RESULTS);

    const params: any = {
      from,
      size: actualSize,
    };

    if (query) {
      params.q = query;
    }

    if (sort) {
      params.sort = sort;
    }

    const response = await axios.get(`${ONISEP_BASE_URL}/dataset`, {
      headers: (await getAuthHeaders()).headers,
      params,
    });

    const truncatedData = applyTruncation(
      response.data,
      MAX_RESULTS,
      'data',
      'total',
      `Results truncated at ${MAX_RESULTS} datasets. Found ${response.data.total} total results. Please refine your query to get more specific results.`,
    );

    return filterLongFields(truncatedData, 300);
  } catch (error: any) {
    return {
      error: error.response?.data || error.message,
    };
  }
}

/**
 * Get detailed information about a specific dataset.
 * @param datasetCode - The code of the dataset
 * @returns {Promise<any>}
 */
async function getDatasetInfo(datasetCode: string): Promise<any> {
  try {
    const response = await axios.get(
      `${ONISEP_BASE_URL}/dataset/${datasetCode}`,
      {
        headers: (await getAuthHeaders()).headers,
      },
    );

    return filterLongFields(response.data, 500);
  } catch (error: any) {
    return {
      error: error.response?.data || error.message,
    };
  }
}

/**
 * Get detailed catalog information with optional full metadata.
 * @param datasetCode - The code of the dataset/catalog
 * @param includeLongFields - Whether to include full long text fields
 * @returns {Promise<any>}
 */
async function getCatalogDetail(
  datasetCode: string,
  includeLongFields: boolean = false,
): Promise<any> {
  try {
    const response = await axios.get(
      `${ONISEP_BASE_URL}/dataset/${datasetCode}`,
      {
        headers: (await getAuthHeaders()).headers,
      },
    );

    if (includeLongFields) {
      return response.data;
    } else {
      return filterLongFields(response.data, 300);
    }
  } catch (error: any) {
    return {
      error: error.response?.data || error.message,
    };
  }
}

/**
 * Search for educational content within a specific dataset.
 *
 * This function returns detailed information about:
 * - Training programs (BTS, DUT, licences, masters, doctorates)
 * - Educational institutions (schools, universities, training centers)
 * - Certifications and diplomas
 * - Program details (duration, cost, admission requirements, curriculum)
 * - School information (address, contact, accessibility, facilities)
 *
 * @param datasetCode - The dataset code (e.g., "605344579a7d7" for national higher education)
 * @param query - Search terms (e.g., "BTS commerce", "ingenieur", "medecine", "design")
 * @param from - Starting index for pagination (default: 0)
 * @param size - Maximum results to return (default: 10, max: 1000)
 * @param sort - Field to sort by (e.g., "name", "-name", "createdAt")
 * @param facets - Advanced filters (e.g., {"ens_commune": "Lyon", "ens_statut": "public", "for_type": "brevet de technicien supérieur"})
 * @returns {Promise<any>} Detailed search results with program and school information
 *
 * Examples:
 * - Find BTS in Lyon: query="BTS", facets={"ens_commune": "Lyon"}
 * - Find public engineering schools: query="ingenieur", facets={"ens_statut": "public"}
 * - Find master's programs: query="master", facets={"for_niveau_de_sortie": "bac + 5"}
 * - Find medical studies: query="medecine OR sante", size=50
 */
async function searchDataset(
  datasetCode: string,
  query?: string,
  from: number = 0,
  size: number = 10,
  sort?: string,
  facets?: Record<string, any>,
): Promise<any> {
  try {
    const MAX_RESULTS = 1000; // API limit
    const actualSize = Math.min(size, MAX_RESULTS);

    const params: any = {
      from,
      size: actualSize,
    };

    if (query) {
      params.q = query;
    }

    if (sort) {
      params.sort = sort;
    }

    // Add facet filters
    if (facets) {
      Object.entries(facets).forEach(([key, value]) => {
        params[`facet.${key}`] = value;
      });
    }

    const response = await axios.get(
      `${ONISEP_BASE_URL}/dataset/${datasetCode}/search`,
      {
        headers: (await getAuthHeaders()).headers,
        params,
      },
    );

    const truncatedData = applyTruncation(
      response.data,
      MAX_RESULTS,
      'data',
      'total',
      `Results truncated at ${MAX_RESULTS} records. Found ${response.data.total} total results. Please refine your query to get more specific results.`,
    );

    return filterLongFields(truncatedData, 400);
  } catch (error: any) {
    return {
      error: error.response?.data || error.message,
    };
  }
}

/**
 * List all available licenses.
 * @param sort - Field to sort by
 * @returns {Promise<any>}
 */
async function listLicenses(sort?: string): Promise<any> {
  try {
    const params: any = {};

    if (sort) {
      params.sort = sort;
    }

    const response = await axios.get(`${ONISEP_BASE_URL}/licenses`, {
      headers: (await getAuthHeaders()).headers,
      params,
    });

    return response.data;
  } catch (error: any) {
    return {
      error: error.response?.data || error.message,
    };
  }
}

/**
 * Get information about a specific license.
 * @param licenseId - The ID of the license
 * @returns {Promise<any>}
 */
async function getLicenseInfo(licenseId: string): Promise<any> {
  try {
    const response = await axios.get(
      `${ONISEP_BASE_URL}/licenses/${licenseId}`,
      {
        headers: (await getAuthHeaders()).headers,
      },
    );

    return response.data;
  } catch (error: any) {
    return {
      error: error.response?.data || error.message,
    };
  }
}

/**
 * Handler for Onisep API tools.
 * Routes requests to appropriate Onisep API functions.
 */
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  switch (request.params.name) {
    case 'list_catalogs': {
      const query = request.params.arguments?.query as string;
      const from = Number(request.params.arguments?.from ?? 0);
      const size = Number(request.params.arguments?.size ?? 10);
      const sort = request.params.arguments?.sort as string;

      const response = await listCatalogs(query, from, size, sort);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(response, null, 2),
          },
        ],
      };
    }

    case 'get_dataset_info': {
      const datasetCode = request.params.arguments?.dataset_code as string;

      if (!datasetCode) {
        throw new Error('Dataset code is required');
      }

      const response = await getDatasetInfo(datasetCode);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(response, null, 2),
          },
        ],
      };
    }

    case 'search_dataset': {
      const datasetCode = request.params.arguments?.dataset_code as string;
      const query = request.params.arguments?.query as string;
      const from = Number(request.params.arguments?.from ?? 0);
      const size = Number(request.params.arguments?.size ?? 10);
      const sort = request.params.arguments?.sort as string;
      const facets = request.params.arguments?.facets as Record<string, any>;

      if (!datasetCode) {
        throw new Error('Dataset code is required');
      }

      const response = await searchDataset(
        datasetCode,
        query,
        from,
        size,
        sort,
        facets,
      );

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(response, null, 2),
          },
        ],
      };
    }

    case 'list_licenses': {
      const sort = request.params.arguments?.sort as string;

      const response = await listLicenses(sort);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(response, null, 2),
          },
        ],
      };
    }

    case 'get_license_info': {
      const licenseId = request.params.arguments?.license_id as string;

      if (!licenseId) {
        throw new Error('License ID is required');
      }

      const response = await getLicenseInfo(licenseId);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(response, null, 2),
          },
        ],
      };
    }

    case 'get_catalog_detail': {
      const datasetCode = request.params.arguments?.dataset_code as string;
      const includeLongFields = Boolean(
        request.params.arguments?.include_long_fields ?? false,
      );

      if (!datasetCode) {
        throw new Error('Dataset code is required');
      }

      const response = await getCatalogDetail(datasetCode, includeLongFields);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(response, null, 2),
          },
        ],
      };
    }

    default:
      throw new Error(`Unknown tool: ${request.params.name}`);
  }
});

/**
 * Start the server using stdio transport.
 */
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error('Server error:', error);
  process.exit(1);
});
