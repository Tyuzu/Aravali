export interface RouteMeta {
  requiresAuth?: boolean;
  roles?: string[];
  roleMatchMode?: "ANY" | "ALL";
  title?: string;
  description?: string;
  keywords?: string;
  [key: string]: unknown;
}

export interface AppRoute {
  path: string;
  component: () => Promise<unknown>;
  functionName: string;
  meta: RouteMeta;
}
