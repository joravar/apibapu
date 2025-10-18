// This script will be run within the webview itself
// It cannot access the main VS Code APIs directly.
(function () {
  const vscode = acquireVsCodeApi();

  // Element references
  const sendButton = document.getElementById('send-button');
  const methodSelect = document.getElementById('method-select');
  const urlInput = document.getElementById('url-input');
  const bodyInput = document.getElementById('request-body');
  const saveButton = document.getElementById('save-button');
  const statusCodeEl = document.getElementById('status-code');
  const authTypeSelect = document.getElementById('auth-type-select');
  const bearerTokenInput = document.getElementById('bearer-token');
  const basicUsernameInput = document.getElementById('basic-username');
  const basicPasswordInput = document.getElementById('basic-password');
  const authBearerDiv = document.getElementById('auth-bearer');
  const authBasicDiv = document.getElementById('auth-basic');
  const headersContainer = document.getElementById('headers-container');
  const addHeaderButton = document.getElementById('add-header-button');
  const testsTextarea = document.getElementById('tests-script');
  const jsonBodyContainer = document.getElementById('json-body-container');
  const graphqlBodyContainer = document.getElementById('graphql-body-container');
  const graphqlQueryTextarea = document.getElementById('graphql-query');
  const graphqlVariablesTextarea = document.getElementById('graphql-variables');
  const formDataBodyContainer = document.getElementById('form-data-body-container');
  const addFormDataButton = document.getElementById('add-form-data-button');
  const environmentContainer = document.getElementById('environment-container');
  const addVariableButton = document.getElementById('add-variable-button');
  const loaderEl = document.getElementById('loader');
  const responseContainerEl = document.getElementById('response-container');
  const responseHeadersEl = document.getElementById('response-headers');
  const responseBodyEl = document.getElementById('response-body');
  const previewTab = document.querySelector('[data-tab="response-preview-tab"]');
  const previewFrame = document.getElementById('preview-frame');
  const previewImage = document.getElementById('preview-image');

  /**
   * Sends a request to the extension.
   */
  function sendRequest() {
    // Ensure elements exist before reading their values
    const method = methodSelect ? methodSelect.value : 'GET';
    const url = urlInput ? urlInput.value : '';
    const body = bodyInput ? bodyInput.value : '';
    const auth = getAuthDetails();
    const headers = getHeaders();
    const bodyType = document.querySelector('input[name="body-type"]:checked')?.value || 'json';
    const graphqlQuery = graphqlQueryTextarea ? graphqlQueryTextarea.value : '';
    const graphqlVariables = graphqlVariablesTextarea ? graphqlVariablesTextarea.value : '';
    const formData = getFormData();
    const tests = testsTextarea ? testsTextarea.value : '';
    const environment = getEnvironment();

    // Show loader and disable button
    if (loaderEl) loaderEl.style.display = 'block';
    if (responseContainerEl) responseContainerEl.style.display = 'none';
    if (sendButton) sendButton.disabled = true;

    // Clear previous response
    if (statusCodeEl) statusCodeEl.textContent = '';
    if (responseHeadersEl) responseHeadersEl.textContent = '';
    if (responseBodyEl) responseBodyEl.textContent = 'Click "Send" to make a request.';

    vscode.postMessage({
      command: 'sendRequest',
      method: method,
      url: url,
      body: body,
      auth: auth,
      headers: headers,
      bodyType: bodyType,
      graphqlQuery: graphqlQuery,
      graphqlVariables: graphqlVariables,
      formData: formData,
      environment: JSON.stringify(environment),
      tests: tests
    });
  }

  /**
   * Sends a message to the extension to save the current request.
   */
  function saveRequest() {
    const method = methodSelect ? methodSelect.value : 'GET';

    const url = urlInput ? urlInput.value : '';
    const body = bodyInput ? bodyInput.value : '';
    const auth = getAuthDetails();
    const headers = getHeaders();
    const bodyType = document.querySelector('input[name="body-type"]:checked')?.value || 'json';
    const graphqlQuery = graphqlQueryTextarea ? graphqlQueryTextarea.value : '';
    const graphqlVariables = graphqlVariablesTextarea ? graphqlVariablesTextarea.value : '';
    const formData = getFormData();
    const tests = testsTextarea ? testsTextarea.value : '';

    vscode.postMessage({
      command: 'saveRequest',
      method: method,
      url: url,
      body: body,
      auth: auth,
      headers: headers,
      bodyType: bodyType,
      graphqlQuery: graphqlQuery,
      graphqlVariables: graphqlVariables,
      formData: formData,
      tests: tests
    });
  }

  /**
   * Handles messages received from the extension.
   * @param {MessageEvent} event The message event.
   */
  function handleMessage(event) {
    const message = event.data;
    switch (message.command) {
      case 'showResponse':
        showResponse(message.data);
        break;
      case 'loadRequest':
        loadRequest(message.data);
        break;
      case 'updateEnvironment':
        loadEnvironment(message.data);
        break;
      case 'loadEnvironment':
        loadEnvironment(message.data);
        break;
      case 'fileSelected':
        document.querySelector(`[data-row-id="${message.rowId}"] .form-data-value`).value = message.filePath;
        break;
    }
  }

  /**
   * Displays the API response in the webview.
   * @param {object} response The response data from the extension.
   */
  function showResponse(response) {
    // @ts-ignore
    const hljs = window.hljs;

    // Hide loader and enable button
    if (loaderEl) loaderEl.style.display = 'none';
    if (responseContainerEl) responseContainerEl.style.display = 'block';
    if (sendButton) sendButton.disabled = false;

    if (previewTab) previewTab.style.display = 'none';
    if (previewFrame) previewFrame.style.display = 'none';
    if (previewImage) previewImage.style.display = 'none';

    if (statusCodeEl) {
      statusCodeEl.textContent = `${response.status} ${response.statusText}`;
    }

    if (responseHeadersEl) {
      const prettyHeaders = JSON.stringify(response.headers, null, 2);
      responseHeadersEl.textContent = prettyHeaders;
      if (hljs) {
        hljs.highlightElement(responseHeadersEl);
      }
    }

    const contentType = response.headers['content-type'] || '';

    if (contentType.includes('text/html')) {
        if (previewTab) previewTab.style.display = 'inline-block';
        if (previewFrame) {
            previewFrame.style.display = 'block';
            previewFrame.srcdoc = response.body;
        }
        if (responseBodyEl) responseBodyEl.textContent = response.body;
    } else if (contentType.startsWith('image/')) {
        if (previewTab) previewTab.style.display = 'inline-block';
        if (previewImage) {
            previewImage.style.display = 'block';
            // The extension must send the image body as a base64 string
            previewImage.src = `data:${contentType};base64,${response.body}`;
        }
        if (responseBodyEl) responseBodyEl.textContent = `[Image data]`;
    } else { // Default to JSON/text
        if (responseBodyEl) {
            const prettyBody = JSON.stringify(response.body, null, 2);
            responseBodyEl.textContent = prettyBody;
            if (hljs) {
                hljs.highlightElement(responseBodyEl);
            }
        }
    }
  }

  /**
   * Loads request data into the input fields.
   * @param {object} request The request data to load.
   */
  function loadRequest(request) {
    // Reset all body fields before loading
    if (bodyInput) bodyInput.value = '';
    if (graphqlQueryTextarea) graphqlQueryTextarea.value = '';
    if (graphqlVariablesTextarea) graphqlVariablesTextarea.value = '';
    loadFormData([]);

    if (methodSelect) {
      methodSelect.value = request.method;
    }
    if (urlInput) {
      urlInput.value = request.url;
    }
    if (bodyInput && request.body) {
      bodyInput.value = request.body;
    }
    if (request.auth) {
      loadAuthDetails(request.auth);
    }
    if (testsTextarea && request.tests) {
      testsTextarea.value = request.tests;
    }
    if (request.headers) {
      loadHeaders(request.headers);
    }
    if (request.bodyType === 'graphql') {
        document.querySelector('input[name="body-type"][value="graphql"]').checked = true;
        if (graphqlQueryTextarea) graphqlQueryTextarea.value = request.graphqlQuery || '';
        if (graphqlVariablesTextarea) graphqlVariablesTextarea.value = request.graphqlVariables || '';
    } else if (request.bodyType === 'form-data') {
        document.querySelector('input[name="body-type"][value="form-data"]').checked = true;
        if (request.formData) {
            loadFormData(request.formData);
        }
    } else {
        document.querySelector('input[name="body-type"][value="json"]').checked = true;
        if (bodyInput) bodyInput.value = request.body || '';
    }
    updateBodyTypeVisibility();
  }

  function updateBodyTypeVisibility() {
    const bodyType = document.querySelector('input[name="body-type"]:checked')?.value;
    if (jsonBodyContainer) jsonBodyContainer.style.display = bodyType === 'json' ? 'block' : 'none';
    if (graphqlBodyContainer) graphqlBodyContainer.style.display = bodyType === 'graphql' ? 'block' : 'none';
    if (formDataBodyContainer) formDataBodyContainer.style.display = bodyType === 'form-data' ? 'block' : 'none';
  }

  /**
   * Gets the current authentication details from the UI.
   * @returns {object}
   */
  function getAuthDetails() {
    const type = authTypeSelect ? authTypeSelect.value : 'none';
    const bearerToken = bearerTokenInput ? bearerTokenInput.value : '';
    const basicUsername = basicUsernameInput ? basicUsernameInput.value : '';
    const basicPassword = basicPasswordInput ? basicPasswordInput.value : '';

    return { type, bearerToken, basicUsername, basicPassword };
  }

  /**
   * Populates the authentication UI from saved data.
   * @param {object} auth
   */
  function loadAuthDetails(auth) {
    if (authTypeSelect) authTypeSelect.value = auth.type;
    if (bearerTokenInput) bearerTokenInput.value = auth.bearerToken || '';
    if (basicUsernameInput) basicUsernameInput.value = auth.basicUsername || '';
    if (basicPasswordInput) basicPasswordInput.value = auth.basicPassword || '';
    updateAuthVisibility();
  }

  /**
   * Shows/hides auth input fields based on the selected auth type.
   */
  function updateAuthVisibility() {
    const selectedType = authTypeSelect ? authTypeSelect.value : 'none';
    if (authBearerDiv) authBearerDiv.style.display = selectedType === 'bearer' ? 'flex' : 'none';
    if (authBasicDiv) authBasicDiv.style.display = selectedType === 'basic' ? 'flex' : 'none';
  }

  /**
   * Handles tab switching.
   * @param {MouseEvent} event
   */
  function handleTabClick(event) {
    const target = event.target;
    if (!target.classList.contains('tab-link')) return;

    document.querySelectorAll('.tab-link').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));

    target.classList.add('active');
    const tabId = target.getAttribute('data-tab');
    const activeContent = document.getElementById(tabId);
    if (activeContent) {
      activeContent.classList.add('active');
    }
  }

  /**
   * Adds a new, empty row for entering a header.
   */
  function addHeaderRow(key = '', value = '') {
    if (!headersContainer) return;

    const row = document.createElement('div');
    row.className = 'header-row';

    const keyInput = document.createElement('input');
    keyInput.type = 'text';
    keyInput.placeholder = 'Key';
    keyInput.className = 'header-key';
    keyInput.value = key;

    const valueInput = document.createElement('input');
    valueInput.type = 'text';
    valueInput.placeholder = 'Value';
    valueInput.className = 'header-value';
    valueInput.value = value;

    const removeButton = document.createElement('button');
    removeButton.textContent = '✕';
    removeButton.onclick = () => row.remove();

    row.appendChild(keyInput);
    row.appendChild(valueInput);
    row.appendChild(removeButton);
    headersContainer.appendChild(row);
  }

  /**
   * Gets all headers from the UI.
   * @returns {Array<{key: string, value: string}>}
   */
  function getHeaders() {
    const rows = document.querySelectorAll('.header-row');
    return Array.from(rows).map(row => ({
      key: row.querySelector('.header-key')?.value || '',
      value: row.querySelector('.header-value')?.value || ''
    })).filter(h => h.key); // Only include headers with a key
  }

  function loadHeaders(headers) {
    if (!headersContainer) return;
    headersContainer.innerHTML = ''; // Clear existing headers
    headers.forEach(header => addHeaderRow(header.key, header.value));
  }

  function addFormDataRow(key = '', value = '', type = 'text') {
    const container = document.getElementById('form-data-container');
    if (!container) return;
    const rowId = `fd-row-${Date.now()}-${Math.random()}`;

    const row = document.createElement('div');
    row.className = 'header-row'; // Re-use the same styling
    row.setAttribute('data-row-id', rowId);

    const keyInput = document.createElement('input');
    keyInput.type = 'text';
    keyInput.placeholder = 'Key';
    keyInput.className = 'form-data-key';
    keyInput.value = key;
    
    const typeSelect = document.createElement('select');
    typeSelect.className = 'form-data-type';
    typeSelect.innerHTML = `
        <option value="text" ${type === 'text' ? 'selected' : ''}>Text</option>
        <option value="file" ${type === 'file' ? 'selected' : ''}>File</option>
    `;

    const valueContainer = document.createElement('div');
    valueContainer.style.flexGrow = '1';

    function updateValueInput() {
        valueContainer.innerHTML = '';
        if (typeSelect.value === 'file') {
            const fileButton = document.createElement('button');
            fileButton.textContent = 'Select File';
            fileButton.className = 'form-data-value-button';
            fileButton.onclick = () => {
                vscode.postMessage({ command: 'selectFile', rowId: rowId });
            };
            const filePathInput = document.createElement('input');
            filePathInput.type = 'text';
            filePathInput.placeholder = 'File path will appear here';
            filePathInput.className = 'form-data-value';
            filePathInput.readOnly = true;
            filePathInput.value = (type === 'file' ? value : '');
            valueContainer.appendChild(fileButton);
            valueContainer.appendChild(filePathInput);
        } else {
            const valueInput = document.createElement('input');
            valueInput.type = 'text';
            valueInput.placeholder = 'Value';
            valueInput.className = 'form-data-value';
            valueInput.value = (type === 'text' ? value : '');
            valueContainer.appendChild(valueInput);
        }
    }

    typeSelect.onchange = updateValueInput;

    const removeButton = document.createElement('button');
    removeButton.textContent = '✕';
    removeButton.onclick = () => row.remove();

    row.appendChild(keyInput);
    row.appendChild(typeSelect);
    row.appendChild(valueContainer);
    row.appendChild(removeButton);
    container.appendChild(row);
    updateValueInput();
  }

  function getFormData() {
    const rows = document.querySelectorAll('#form-data-container .header-row');
    return Array.from(rows).map(row => ({
      key: row.querySelector('.form-data-key')?.value || '',
      value: row.querySelector('.form-data-value')?.value || '',
      type: row.querySelector('.form-data-type')?.value || 'text'
    })).filter(h => h.key);
  }

  function loadFormData(formData) {
    const container = document.getElementById('form-data-container');
    if (!container) return;
    container.innerHTML = ''; // Clear existing
    if (formData) {
      formData.forEach(item => addFormDataRow(item.key, item.value, item.type));
    }
  }

  /**
   * Adds a new, empty row for entering an environment variable.
   */
  function addVariableRow(key = '', value = '') {
    if (!environmentContainer) return;

    const row = document.createElement('div');
    row.className = 'header-row'; // Re-use the same styling

    const keyInput = document.createElement('input');
    keyInput.type = 'text';
    keyInput.placeholder = 'Variable Name';
    keyInput.className = 'env-key';
    keyInput.value = key;

    const valueInput = document.createElement('input');
    valueInput.type = 'text';
    valueInput.placeholder = 'Variable Value';
    valueInput.className = 'env-value';
    valueInput.value = value;

    const removeButton = document.createElement('button');
    removeButton.textContent = '✕';
    removeButton.onclick = () => {
        row.remove();
        saveEnvironment(); // Auto-save on remove
    };

    const autoSave = () => saveEnvironment();
    keyInput.addEventListener('blur', autoSave);
    valueInput.addEventListener('blur', autoSave);

    row.appendChild(keyInput);
    row.appendChild(valueInput);
    row.appendChild(removeButton);
    environmentContainer.appendChild(row);
  }

  function getEnvironment() {
    const rows = document.querySelectorAll('#environment-container .header-row');
    const env = {};
    rows.forEach(row => {
      const key = row.querySelector('.env-key')?.value;
      const value = row.querySelector('.env-value')?.value;
      if (key) {
        env[key] = value;
      }
    });
    return env;
  }

  function loadEnvironment(envString) {
    if (!environmentContainer) return;
    environmentContainer.innerHTML = ''; // Clear existing
    try {
        const env = JSON.parse(envString);
        for (const key in env) {
            addVariableRow(key, env[key]);
        }
    } catch (e) { /* Ignore invalid JSON */ }
  }

  function saveEnvironment() {
      const env = getEnvironment();
      vscode.postMessage({
          command: 'saveEnvironment',
          environment: JSON.stringify(env, null, 2)
      });
  }

  // Add event listeners
  if (sendButton) {
    sendButton.addEventListener('click', sendRequest);
  }
  if (saveButton) {
    saveButton.addEventListener('click', saveRequest);
  }
  if (addVariableButton) {
    addVariableButton.addEventListener('click', () => addVariableRow());
  }
  if (addHeaderButton) {
    addHeaderButton.addEventListener('click', () => addHeaderRow());
  }
  if (addFormDataButton) {
    addFormDataButton.addEventListener('click', () => addFormDataRow());
  }
  document.querySelectorAll('input[name="body-type"]').forEach(radio => {
    radio.addEventListener('change', updateBodyTypeVisibility);
  });

  if (authTypeSelect) {
    authTypeSelect.addEventListener('change', updateAuthVisibility);
  }
  document.querySelector('.tabs')?.addEventListener('click', handleTabClick);
  document.querySelector('.response-tabs')?.addEventListener('click', handleTabClick);
  window.addEventListener('message', handleMessage);

  // Tell the extension that the webview is ready to receive data
  vscode.postMessage({ command: 'webviewReady' });
}());
