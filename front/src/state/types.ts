export interface User {
    id?: string | number;
    userid?: string | number;
    username?: string;
    name?: string;
    [key: string]: unknown;
}

export type AuthStatus = "idle" | "refreshing" | "authenticated" | "unauthenticated";

export interface AuthState {
    isAuthenticated: boolean;
    loading: boolean;
    status: AuthStatus;
    accessToken: string | null;
    user: User | null;
    roles: string[];
    permissions: string[];
}

export interface UIState {
    isLoading: boolean;
    hasUnsavedChanges: boolean;
}

export interface RouteState {
    lastPath: string;
    currentRoute: unknown | null;
}

export interface NotificationState {
    unreadMessages: number;
    unreadNotifications: number;
}

export interface AppState {
    auth: AuthState;
    ui: UIState;
    route: RouteState;
    profile: Record<string, unknown>;
    notifications: NotificationState;
    userProfile: Record<string, unknown>;
    socket: unknown | null;
    environment: Record<string, unknown>;
    lang: string;
    currentChatId: string | number | null;
    isLoading: boolean;
    favFarms: string[];
    isLoggedIn: boolean;
    token: string | null;
    user: User | null;
    username: string;
    userid: string | number | null;
    roles: string[];
    permissions: string[];
    unreadMessages: number;
    unreadNotifications: number;
    lastPath: string;
    currentRoute: unknown | null;
    routeCache: Map<unknown, unknown>;
    routeState: Map<unknown, unknown>;
}

export type StateKey = keyof AppState;
export type StateListener = (value: unknown, state: AppState) => void;
export type Unsubscribe = () => void;

export interface SetStateOptions {
    persist?: boolean;
    broadcast?: boolean;
}

export interface SubscribeOptions {
    immediate?: boolean;
}
