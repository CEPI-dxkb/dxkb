export interface JsonRpcRequest {
  id: number;
  method: string;
  params: unknown[];
  jsonrpc: "2.0";
}

export interface JsonRpcResponse<T = unknown> {
  id: number;
  result?: T;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
  jsonrpc: "2.0";
}

export type JobStatus =
  | "pending"
  | "queued"
  | "init"
  | "running"
  | "in-progress"
  | "completed"
  | "failed"
  | "cancelled"
  | "error"
  | "deleted";

export interface JobBase {
  id: string;
  app: string;
  status: JobStatus;
  submit_time: string;
  start_time?: string;
  completed_time?: string;
  owner: string;
  parameters: Record<string, unknown>;
  output_path?: string;
  output_file?: string;
}

export interface JobListItem extends JobBase {
  app_spec?: {
    id: string;
    script: string;
    label: string;
    description: string;
  };
  elapsed_time?: number;
  req_memory?: string;
  req_cpu?: number;
  req_runtime?: string;
  /**
   * Set on a row the Jobs page adds for a run that is not a BV-BRC job (a GoWe
   * run): `href` is the service's own page for it. A BV-BRC row never has it.
   */
  externalRun?: { href: string };
}

export interface JobSummary extends JobBase {
  stdout_shock_node?: string;
  stderr_shock_node?: string;
  hostname?: string;
  pid?: number;
  exitcode?: number;
  maxrss?: number;
  user_cpu?: number;
  sys_cpu?: number;
  wall_clock?: number;
}

export interface JobDetails extends JobSummary {
  monitor_url?: string;
  app_definition?: {
    id: string;
    script: string;
    label: string;
    description: string;
    parameters: {
      id: string;
      label: string;
      required: boolean;
      default?: unknown;
      type: string;
    }[];
  };
  stdout?: string;
  stderr?: string;
}

export interface QueryJobDetailsParams {
  job_id: string;
  include_logs?: boolean;
}

export interface KillJobParams {
  job_id: string;
}

export interface FetchJobOutputParams {
  job_id: string;
  output_type: "stdout" | "stderr";
}

export interface SubmitServiceParams {
  app_name: string;
  app_params: Record<string, unknown>;
}

export type QueryJobDetailsResponse = JobDetails;
// Raw JSON-RPC result is [status_code, message], e.g. [1, "Canceled 18978105"]
export type KillJobRawResponse = [number, string];
export interface KillJobResponse {
  success: boolean;
  message: string;
}
export type FetchJobOutputResponse = string;
export interface SubmitServiceResponse {
  success: boolean;
  job: [
    {
      id: string;
      app: string;
      status: JobStatus;
      submit_time: string;
      params: Record<string, unknown>;
    },
  ];
}

export interface EnumerateTasksFilteredParams {
  offset: number;
  limit: number;
  include_archived?: boolean;
  sort_field?: string;
  sort_order?: "asc" | "desc";
  app?: string;
  start_time?: string;
  end_time?: string;
  /** Exact `service_status` match; the backend counts it in `totalTasks` too. */
  status?: string;
}

export interface EnumerateTasksFilteredResponse {
  jobs: JobListItem[];
  totalTasks: number;
}

export interface QueryTaskSummaryFilteredParams {
  include_archived?: boolean;
}
export type QueryTaskSummaryFilteredResponse = Record<string, number>;

export interface QueryAppSummaryFilteredParams {
  include_archived?: boolean;
}
export type QueryAppSummaryFilteredResponse = Record<string, number>;

export interface WorkspaceError {
  code: number;
  message: string;
  details?: string;
}
