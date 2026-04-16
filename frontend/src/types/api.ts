export interface UploadResponse {
  batch_id: number;
  status: string;
  duplicate_file: boolean;
  duplicate_of_batch_id?: number | null;
  message: string;
}

export interface UploadStatsResponse {
  total_uploaded_files: number;
  today_uploaded_files: number;
}

export interface UploadSnapshotItem {
  id: number;
  row_number: number;
  status: string;
  failure_reason?: string | null;
  exact_duplicate_record_id?: number | null;
  suspected_match_ids?: number[] | null;
  raw_data: Record<string, unknown>;
  normalized_data?: Record<string, unknown> | null;
}

export interface UploadBatchDetail {
  id: number;
  file_name: string;
  file_hash: string;
  file_size: number;
  uploader?: string | null;
  template_version: string;
  status: string;
  duplicate_of_batch_id?: number | null;
  total_rows: number;
  inserted_rows: number;
  exact_duplicate_rows: number;
  suspected_duplicate_rows: number;
  failed_rows: number;
  error_message?: string | null;
  uploaded_at: string;
  completed_at?: string | null;
  duplicate_of?: {
    id: number;
    file_name: string;
    file_hash: string;
    template_version: string;
    status: string;
    uploaded_at: string;
  } | null;
  snapshots: UploadSnapshotItem[];
}

export interface RecommendationSummary {
  id: number;
  batch_id: number;
  row_number: number;
  sequence_number?: string | null;
  recommender_name: string;
  recommender_org_title: string;
  reserve_category: string;
  candidate_name: string;
  candidate_org_title: string;
  recorder_name?: string | null;
  recorded_at?: string | null;
  remark?: string | null;
  has_suspected_duplicate: boolean;
  created_at: string;
}

export interface RecommendationListResponse {
  items: RecommendationSummary[];
  total: number;
}

export interface RecommendationDetail extends RecommendationSummary {
  batch: {
    id: number;
    file_name: string;
    file_hash: string;
    template_version: string;
    status: string;
    uploaded_at: string;
  };
  snapshot?: {
    id: number;
    row_number: number;
    status: string;
    raw_data: Record<string, unknown>;
    normalized_data?: Record<string, unknown> | null;
    failure_reason?: string | null;
    exact_duplicate_record_id?: number | null;
    suspected_match_ids?: number[] | null;
    created_at: string;
  } | null;
}
