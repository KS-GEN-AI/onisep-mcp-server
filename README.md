# Onisep Open Data MCP Server

Talk to Onisep Open Data API

This is a TypeScript-based MCP server that provides tools to interact with the Onisep Open Data API. It provides access to educational datasets and training information from the French National Office for Information on Education and Careers (Onisep).

## Features

- **Transparent Authentication**: Works in non-authenticated mode by default (limited quota for testing)
- **Optional Authentication**: Set environment variables for higher quotas and authenticated access
- **Pagination Support**: All tools support pagination to handle large datasets efficiently
- **Rate Limiting**: Built-in response size limits to prevent memory saturation
- **Dataset Discovery**: Browse and search through available educational datasets
- **Data Search**: Search within specific datasets with advanced filtering options

## Onisep API Tools

### `list_catalogs`

- **Purpose**: List all available datasets/catalogs from Onisep Open Data API.
- **Parameters**:
  - `query` (optional): Search query to filter datasets by name or description
  - `from` (optional): Index of the first result to return (pagination, default: 0)
  - `size` (optional): Maximum number of results to return (max 1000, default: 10)
  - `sort` (optional): Field to sort by (e.g., "name" or "-name" for descending)

**Example usage**:

```json
{
  "query": "formation",
  "size": 20,
  "sort": "-name"
}
```

### `get_dataset_info`

- **Purpose**: Get detailed information about a specific dataset by its code.
- **Parameters**:
  - `dataset_code` (required): The code of the dataset (e.g., "57daa24b35d4d")

**Example usage**:

```json
{
  "dataset_code": "57daa24b35d4d"
}
```

### `search_dataset`

- **Purpose**: Search within a specific dataset using filters and pagination.
- **Parameters**:
  - `dataset_code` (required): The code of the dataset to search in
  - `query` (optional): Search query string
  - `from` (optional): Index of the first result to return (pagination, default: 0)
  - `size` (optional): Maximum number of results to return (max 1000, default: 10)
  - `sort` (optional): Field to sort by (e.g., "field" or "-field" for descending)
  - `facets` (optional): Facet filters as key-value pairs (e.g., {"region": "Ile-de-France"})

**Example usage**:

```json
{
  "dataset_code": "57daa24b35d4d",
  "query": "bachelor",
  "facets": { "region": "Ile-de-France" },
  "size": 50
}
```

### `list_licenses`

- **Purpose**: List all available licenses from Onisep Open Data API.
- **Parameters**:
  - `sort` (optional): Field to sort by (e.g., "title" or "-title" for descending)

### `get_license_info`

- **Purpose**: Get detailed information about a specific license.
- **Parameters**:
  - `license_id` (required): The ID of the license

## Authentication

The server works in **non-authenticated mode by default**, which provides limited quotas suitable for testing and development. For production use with higher quotas, you can optionally set up authentication:

### Non-Authenticated Mode (Default)

No configuration required - works out of the box with limited quotas for testing.

### Authenticated Mode (Optional)

Set these environment variables for higher quotas:

```bash
export ONISEP_EMAIL="your-email@example.com"
export ONISEP_PASSWORD="your-password"
export ONISEP_APPLICATION_ID="your-application-id"
```

To get credentials:

1. Create a developer account on the [Onisep Open Data platform](https://opendata.onisep.fr/)
2. Use the credentials in the environment variables above

## Development

Install dependencies:

```bash
npm install
```

Build the server:

```bash
npm run build
```

For development with auto-rebuild:

```bash
npm run watch
```

## Installation

To use with Claude Desktop, add the server config:

On MacOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
On Windows: `%APPDATA%/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "Onisep communication server": {
      "command": "node",
      "args": ["/PATH_TO_THE_PROJECT/build/index.js"],
      "env": {
        "ONISEP_EMAIL": "your-email@example.com",
        "ONISEP_PASSWORD": "your-password",
        "ONISEP_APPLICATION_ID": "your-application-id"
      }
    }
  }
}
```

**Note**: No environment variables are required for basic usage. Add them only if you need higher quotas.

### Debugging

Since MCP servers communicate over stdio, debugging can be challenging. We recommend using the [MCP Inspector](https://github.com/modelcontextprotocol/inspector), which is available as a package script:

```bash
npm run inspector
```

The Inspector will provide a URL to access debugging tools in your browser.

## API Limits and Best Practices

- **Non-authenticated requests**: Very limited quota (typically 5 requests per day)
- **Authenticated requests**: Higher quotas based on your account
- **Response size limits**: Maximum 1000 results per request to prevent memory issues
- **Pagination**: Use `from` and `size` parameters to navigate large datasets
- **Rate limiting**: The API may change quotas at any time - implement local caching for production use

## License

This project is licensed under the same terms as the Onisep Open Data (ODBL license).
