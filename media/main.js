// This script will be run within the webview itself
// It cannot access the main VS Code APIs directly.
(function () {
  const vscode = acquireVsCodeApi();

  // Element references
  const sendButton = document.getElementById('send-button');
  const cancelButton = document.getElementById('cancel-button');
  const methodSelect = document.getElementById('method-select');
  const urlInput = document.getElementById('url-input');
  const bodyInput = document.getElementById('request-body');
  const saveButton = document.getElementById('save-button');
  const statusCodeEl = document.getElementById('status-code');
  const authTypeSelect = document.getElementById('auth-type-select');
  const bearerTokenInput = document.getElementById('bearer-token');
  const basicUsernameInput = document.getElementById('basic-username');
  const basicPasswordInput = document.getElementById('basic-password');
  const apiKeyKeyInput = document.getElementById('api-key-key');
  const apiKeyValueInput = document.getElementById('api-key-value');
  const apiKeyAddToSelect = document.getElementById('api-key-add-to');
  const authBearerDiv = document.getElementById('auth-bearer');
  const authBasicDiv = document.getElementById('auth-basic');
  const authApiKeyDiv = document.getElementById('auth-api-key');
  const headersContainer = document.getElementById('headers-container');
  const addHeaderButton = document.getElementById('add-header-button');
  const testsTextarea = document.getElementById('tests-script');
  const jsonBodyContainer = document.getElementById('json-body-container');
  const graphqlBodyContainer = document.getElementById('graphql-body-container');
  const graphqlQueryTextarea = document.getElementById('graphql-query');
  const graphqlVariablesTextarea = document.getElementById('graphql-variables');
  const graphqlQueryHighlight = document.getElementById('graphql-query-highlight');
  const graphqlVariablesHighlight = document.getElementById('graphql-variables-highlight');
  const formDataBodyContainer = document.getElementById('form-data-body-container');
  const addFormDataButton = document.getElementById('add-form-data-button');
  const environmentContainer = document.getElementById('environment-container');
  const environmentSelect = document.getElementById('environment-select');
  const addEnvironmentButton = document.getElementById('add-environment-button');
  const deleteEnvironmentButton = document.getElementById('delete-environment-button');
  const addVariableButton = document.getElementById('add-variable-button');
  const loaderEl = document.getElementById('loader');
  const responseContainerEl = document.getElementById('response-container');
  const responseHeadersEl = document.getElementById('response-headers');
  const responseBodyEl = document.getElementById('response-body');
  const previewTab = document.querySelector('[data-tab="response-preview-tab"]');
  const previewFrame = document.getElementById('preview-frame');
  const copyResponseButton = document.getElementById('copy-response-button');
  const requestBodyHighlight = document.getElementById('request-body-highlight');
  const previewImage = document.getElementById('preview-image');

  // State
  let state = {
      environments: { 'Globals': {} },
      activeEnvironment: 'Globals',
      currentRequestId: null
  };

  // Initial setup
  if (loaderEl) {
    loaderEl.style.display = 'none';
  }

  /**
   * Updates the syntax highlighting in the JSON body editor.
   * @param {HTMLTextAreaElement} inputEl The textarea element.
   * @param {HTMLElement} highlightEl The pre element for highlighting.
   * @param {string} language The language for highlight.js.
   */
  function updateHighlight(inputEl, highlightEl, language) {
    if (!inputEl || !highlightEl) return;
    // @ts-ignore
    const hljs = window.hljs;

    const codeElement = highlightEl.querySelector('code');
    if (codeElement) {
        codeElement.textContent = inputEl.value;
        if (hljs) hljs.highlightElement(codeElement);
    }
  }

  /**
   *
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

    // Show loader and disable button
    if (loaderEl) loaderEl.style.display = 'block';
    if (responseContainerEl) responseContainerEl.style.display = 'none';
    if (sendButton) sendButton.style.display = 'none';
    if (cancelButton) cancelButton.style.display = 'inline-block';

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
      tests: tests
    });
  }

  /**
   * Sends a message to the extension to save the current request.
   */
  function saveRequest() {
    if (state.currentRequestId) {
        updateRequest();
        return;
    }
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
   * Sends a message to the extension to update the current request.
   */
  function updateRequest() {
      if (!state.currentRequestId) return;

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
          command: 'updateRequest',
          id: state.currentRequestId,
          data: {
              method, url, body, auth, headers, bodyType,
              graphqlQuery, graphqlVariables, formData, tests
          }
      });
      vscode.postMessage({ command: 'showInfo', text: 'Request Saved!' });
  }

  function generateCode() {
    const method = methodSelect ? methodSelect.value : 'GET';
    const url = urlInput ? urlInput.value : '';
    const body = bodyInput ? bodyInput.value : '';
    const auth = getAuthDetails();
    const headers = getHeaders();
    const bodyType = document.querySelector('input[name="body-type"]:checked')?.value || 'json';
    const graphqlQuery = graphqlQueryTextarea ? graphqlQueryTextarea.value : '';
    const graphqlVariables = graphqlVariablesTextarea ? graphqlVariablesTextarea.value : '';
    const formData = getFormData();

    vscode.postMessage({
        command: 'generateCode',
        method: method,
        url: url,
        body: body,
        auth: auth,
        headers: headers,
        bodyType: bodyType,
        graphqlQuery: graphqlQuery,
        graphqlVariables: graphqlVariables,
        formData: formData,
    });
  }

  function cancelRequest() {
      vscode.postMessage({ command: 'cancelRequest' });
      if (sendButton) sendButton.style.display = 'inline-block';
      if (cancelButton) cancelButton.style.display = 'none';
      if (loaderEl) loaderEl.style.display = 'none';
  }

  /**
   * Copies the response body to the clipboard.
   */
  function copyResponseBody() {
      if (responseBodyEl && responseBodyEl.textContent) {
          navigator.clipboard.writeText(responseBodyEl.textContent)
              .then(() => {
                  vscode.postMessage({ command: 'showInfo', text: 'Response copied to clipboard!' });
              });
      }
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
      case 'loadEnvironments':
        loadEnvironments(message.data.environments, message.data.activeEnvironment);
        break;
      case 'fileSelected':
        document.querySelector(`[data-row-id="${message.rowId}"] .form-data-value`).value = message.filePath;
        break;
      case 'requestCanceled':
        if (sendButton) sendButton.style.display = 'inline-block';
        if (cancelButton) cancelButton.style.display = 'none';
        if (loaderEl) loaderEl.style.display = 'none';
        if (responseBodyEl) responseBodyEl.textContent = 'Request Canceled.';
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
    if (sendButton) sendButton.style.display = 'inline-block';
    if (cancelButton) cancelButton.style.display = 'none';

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
    state.currentRequestId = request.id || null;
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
    updateJsonHighlight();

    if (bodyInput && requestBodyHighlight) {
        bodyInput.scrollTop = requestBodyHighlight.scrollTop;
    }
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
    const apiKeyKey = apiKeyKeyInput ? apiKeyKeyInput.value : '';
    const apiKeyValue = apiKeyValueInput ? apiKeyValueInput.value : '';
    const apiKeyAddTo = apiKeyAddToSelect ? apiKeyAddToSelect.value : 'headers';

    return { type, bearerToken, basicUsername, basicPassword, apiKeyKey, apiKeyValue, apiKeyAddTo };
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
    if (apiKeyKeyInput) apiKeyKeyInput.value = auth.apiKeyKey || '';
    if (apiKeyValueInput) apiKeyValueInput.value = auth.apiKeyValue || '';
    if (apiKeyAddToSelect) apiKeyAddToSelect.value = auth.apiKeyAddTo || 'headers';
    updateAuthVisibility();
  }

  /**
   * Shows/hides auth input fields based on the selected auth type.
   */
  function updateAuthVisibility() {
    const selectedType = authTypeSelect ? authTypeSelect.value : 'none';
    if (authBearerDiv) authBearerDiv.style.display = selectedType === 'bearer' ? 'flex' : 'none';
    if (authBasicDiv) authBasicDiv.style.display = selectedType === 'basic' ? 'flex' : 'none';
    if (authApiKeyDiv) authApiKeyDiv.style.display = selectedType === 'apiKey' ? 'flex' : 'none';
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

  function loadEnvironmentUI(env) {
    if (!environmentContainer) return;
    environmentContainer.innerHTML = ''; // Clear existing
    for (const key in env) {
        addVariableRow(key, env[key]);
    }
  }

  function saveEnvironment() {
      const currentEnvName = environmentSelect.value;
      if (!currentEnvName) return;

      state.environments[currentEnvName] = getEnvironment();

      vscode.postMessage({
          command: 'saveEnvironments',
          environments: state.environments
      });
  }

  function loadEnvironments(environments, active) {
      state.environments = environments || { 'Globals': {} };
      if (!state.environments['Globals']) {
          state.environments['Globals'] = {};
      }
      state.activeEnvironment = active || 'Globals';

      populateEnvironmentSelect();
      environmentSelect.value = state.activeEnvironment;
      loadEnvironmentUI(state.environments[state.activeEnvironment] || {});
  }

  function populateEnvironmentSelect() {
      environmentSelect.innerHTML = '';
      for (const envName in state.environments) {
          const option = document.createElement('option');
          option.value = envName;
          option.textContent = envName;
          environmentSelect.appendChild(option);
      }
  }

  function onEnvironmentChange() {
      const newActiveEnv = environmentSelect.value;
      state.activeEnvironment = newActiveEnv;
      loadEnvironmentUI(state.environments[newActiveEnv] || {});
      vscode.postMessage({ command: 'setActiveEnvironment', name: newActiveEnv });
  }

  function addEnvironment() {
      const newName = prompt('Enter new environment name:');
      if (newName && !state.environments[newName]) {
          state.environments[newName] = {};
          state.activeEnvironment = newName;
          populateEnvironmentSelect();
          environmentSelect.value = newName;
          onEnvironmentChange();
          saveEnvironment();
      } else if (newName) {
          alert('An environment with that name already exists.');
      }
  }

  function deleteEnvironment() {
      const envToDelete = environmentSelect.value;
      if (envToDelete && envToDelete !== 'Globals') {
          if (confirm(`Are you sure you want to delete the "${envToDelete}" environment?`)) {
              delete state.environments[envToDelete];
              state.activeEnvironment = 'Globals';
              populateEnvironmentSelect();
              environmentSelect.value = 'Globals';
              onEnvironmentChange();
              saveEnvironment();
          }
      } else if (envToDelete === 'Globals') {
          alert('Cannot delete the Globals environment.');
      }
  }

  // Add event listeners
  if (sendButton) {
    sendButton.addEventListener('click', sendRequest);
  }
  if (cancelButton) {
    cancelButton.addEventListener('click', cancelRequest);
  }
  if (saveButton) {
    saveButton.addEventListener('click', saveRequest);
  }
  const generateCodeButton = document.getElementById('generate-code-button');
  if (generateCodeButton) {
    generateCodeButton.addEventListener('click', generateCode);
  }
  if (addEnvironmentButton) {
    addEnvironmentButton.addEventListener('click', addEnvironment);
  }
  if (deleteEnvironmentButton) {
    deleteEnvironmentButton.addEventListener('click', deleteEnvironment);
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
  if (environmentSelect) {
    environmentSelect.addEventListener('change', onEnvironmentChange);
  }
  if (copyResponseButton) {
    copyResponseButton.addEventListener('click', copyResponseBody);
  }

  // Setup syntax highlighting for editors
  const editors = [
      { input: bodyInput, highlight: requestBodyHighlight, lang: 'json' },
      { input: graphqlQueryTextarea, highlight: graphqlQueryHighlight, lang: 'graphql' },
      { input: graphqlVariablesTextarea, highlight: graphqlVariablesHighlight, lang: 'json' }
  ];

  editors.forEach(({ input, highlight, lang }) => {
      if (input && highlight) {
          input.addEventListener('input', () => updateHighlight(input, highlight, lang));
          input.addEventListener('scroll', () => {
              highlight.scrollTop = input.scrollTop;
              highlight.scrollLeft = input.scrollLeft;
          });
      }
  });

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
