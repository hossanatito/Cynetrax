export interface FixtureServer {
  url: string;
  port: number;
  close(): Promise<void>;
}
export function startServer(port?: number): Promise<FixtureServer>;

export interface FixtureResponse {
  status?: number;
  type: string;
  body: string;
  headers?: Record<string, string>;
  delay?: number;
}
export function respond(request: { url: string; method?: string; host?: string; cookie?: string }): FixtureResponse;
