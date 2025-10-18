import { AuthDetails } from './SavedRequestsProvider';

export function substituteVariables(text: string, environment: { [key: string]: string }): string {
    if (!text) return text;
    return text.replace(/\{\{(\w+)\}\}/g, (match, variableName) => {
        return environment[variableName] || match;
    });
}

export function substituteAuth(auth: AuthDetails, environment: { [key: string]: string }): AuthDetails {
    if (!auth) return auth;

    const newAuth = { ...auth };
    if (newAuth.bearerToken) {
        newAuth.bearerToken = substituteVariables(newAuth.bearerToken, environment);
    }
    if (newAuth.basicUsername) {
        newAuth.basicUsername = substituteVariables(newAuth.basicUsername, environment);
    }
    if (newAuth.basicPassword) {
        newAuth.basicPassword = substituteVariables(newAuth.basicPassword, environment);
    }
    return newAuth;
}