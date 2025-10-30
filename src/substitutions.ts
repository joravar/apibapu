import { AuthDetails } from './SavedRequestsProvider';

function generateDynamicVariable(variableName: string): string | null {
    switch (variableName) {
        case '$timestamp':
            return Math.floor(Date.now() / 1000).toString();
        case '$guid':
            return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
                const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
                return v.toString(16);
            });
        default:
            return null;
    }
}

export function substituteVariables(text: string, ...environments: ({ [key: string]: string } | undefined)[]): string {
    if (!text) return text;
    const combinedEnv = Object.assign({}, ...environments.filter(Boolean));
    return text.replace(/\{\{([$\w]+)\}\}/g, (match, variableName) => {
        if (variableName.startsWith('$')) {
            return generateDynamicVariable(variableName) || match;
        }
        return combinedEnv[variableName] || match;
    });
}

export function substituteAuth(auth: AuthDetails, ...environments: ({ [key: string]: string } | undefined)[]): AuthDetails {
    if (!auth) return auth;

    const newAuth = { ...auth };
    if (newAuth.bearerToken) {
        newAuth.bearerToken = substituteVariables(newAuth.bearerToken, ...environments);
    }
    if (newAuth.basicUsername) {
        newAuth.basicUsername = substituteVariables(newAuth.basicUsername, ...environments);
    }
    if (newAuth.basicPassword) {
        newAuth.basicPassword = substituteVariables(newAuth.basicPassword, ...environments);
    }
    if (newAuth.apiKeyKey) {
        newAuth.apiKeyKey = substituteVariables(newAuth.apiKeyKey, ...environments);
    }
    if (newAuth.apiKeyValue) {
        newAuth.apiKeyValue = substituteVariables(newAuth.apiKeyValue, ...environments);
    }
    return newAuth;
}