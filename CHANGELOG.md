# Changelog

All notable changes to this project will be documented in this file.

## [1.0.5]

### Fixed
- **Data Persistence**: Fixed a critical issue, particularly on macOS, where saved requests and environments would be lost after restarting VS Code by switching to global storage.

## [1.0.4]

### Fixed
- Fixed an issue where importing Postman collections that contained requests at the root level (not inside a folder) would fail.

## [1.0.3]

### Fixed
- Fixed an error "t is not iterable" when importing some Postman collections, especially those with empty folders.

## [1.0.2]

### Added
- **Save vs Save As**: Saving an existing request now updates it directly instead of asking to save as a new request.
- **Duplicate Request**: You can now duplicate a saved request from the context menu.
- **Syntax Highlighting**: The JSON body, GraphQL query, and GraphQL variables editors now have syntax highlighting for a better editing experience.
- **Copy Response**: A "Copy" button has been added to the response panel to easily copy the response body to the clipboard.
- **Cancel Request**: You can now cancel an in-flight API request using the "Cancel" button.
- **Import/Export Collection**: Added the ability to import and export your request collections as JSON files, including support for importing Postman collections.

### Fixed
- **UI Improvements**:
    - Fixed an issue where the response box showed a loading spinner on startup.
    - Corrected the layout of the Basic Auth input boxes to prevent them from being too long.
    - Improved the layout of the "Headers" tab to give more space to the value field.
- **Compilation Errors**: Resolved various TypeScript compilation errors to ensure a stable build.

## [1.0.0]

- Initial release of API Bapu.
- Core features including sending GET, POST, PUT, DELETE requests.
- Support for Headers and Authorization (Basic, Bearer Token, API Key).
- Request History and Saved Requests management.
- Environment and Global variable support.
- Code generation for cURL and Python requests.