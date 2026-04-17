export interface UploadResponse {
  batch_id: number;
  status: string;
  duplicate_file: boolean;
  duplicate_of_batch_id?: number | null;
  total_rows: number;
  inserted_rows: number;
  exact_duplicate_rows: number;
  suspected_duplicate_rows: number;
  failed_rows: number;
  message: string;
}

export interface UploadStatsResponse {
  total_uploaded_files: number;
  today_uploaded_files: number;
}

export interface UploadBatchSummary {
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
}

export interface UploadBatchListResponse {
  items: UploadBatchSummary[];
  total: number;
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
  prof_qual?: string | null;
  prof_quant?: string | null;
  comp_qual?: string | null;
  comp_quant?: string | null;
  innov_qual?: string | null;
  innov_quant?: string | null;
  manage_qual?: string | null;
  manage_quant?: string | null;
  title_qual?: string | null;
  title_quant?: string | null;
  exp_qual?: string | null;
  exp_quant?: string | null;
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

export interface RecommendationStatsResponse {
  unique_candidates: number;
  unique_recommenders: number;
  metric_3: number;
  metric_4: number;
}

export interface RecommenderBrief {
  name: string;
  org_title: string;
}

export interface SummarySourceRecord {
  id: number;
  batch_id: number;
  batch_file_name?: string | null;
  row_number: number;
  recommender_name: string;
  recommender_org_title: string;
  candidate_org_title: string;
  recorder_name?: string | null;
  recorded_at?: string | null;
  remark?: string | null;
}

export interface SameNameRelatedSummary {
  summary_index: number;
  candidate_org_title: string;
  recommender_count: number;
  file_names: string[];
  is_current: boolean;
}

export interface QualitativeDetailItem {
  recommender_name: string;
  recommender_org_title: string;
  text: string;
}

export interface QualitativeSummary {
  filled_count: number;
  items: QualitativeDetailItem[];
}

export interface QuantitativeDetailItem {
  recommender_name: string;
  recommender_org_title: string;
  score: number;
}

export interface QuantitativeSummary {
  average?: number | null;
  score_count: number;
  items: QuantitativeDetailItem[];
}

export interface AbilitySummary {
  qualitative: QualitativeSummary;
  quantitative: QuantitativeSummary;
}

export interface CandidateSummary {
  summary_index: number;
  candidate_name: string;
  candidate_org_title: string;
  reserve_categories: string[];
  recommender_count: number;
  recommenders: RecommenderBrief[];
  recorder_names: string[];
  recorded_at_values: string[];
  remarks: string[];
  source_records: SummarySourceRecord[];
  prof: AbilitySummary;
  comp: AbilitySummary;
  innov: AbilitySummary;
  manage: AbilitySummary;
  title: AbilitySummary;
  exp: AbilitySummary;
  same_name_conflict: boolean;
  same_name_confirmed: boolean;
  same_name_org_titles: string[];
  same_name_related_summaries: SameNameRelatedSummary[];
  latest_record_id: number;
  latest_created_at: string;
}

export interface CandidateSummaryListResponse {
  items: CandidateSummary[];
  total: number;
}

export interface QuantitativeOverviewItem {
  key: string;
  label: string;
  average?: number | null;
  score_count: number;
}

export interface CandidateSummaryStatsResponse {
  unique_candidates: number;
  unique_recommenders: number;
  quantitative_overview: QuantitativeOverviewItem[];
  metric_3: number;
  metric_4: number;
}

export interface OverviewCardMetric {
  key: string;
  label: string;
  value: number;
  suffix?: string | null;
  description?: string | null;
}

export type AbilityLevelKey = "excellent" | "good" | "average";

export interface AbilityLevelDistributionItem {
  level_key: AbilityLevelKey;
  label: string;
  count: number;
}

export interface AbilityReportItem {
  key: string;
  label: string;
  average?: number | null;
  score_count: number;
  levels: AbilityLevelDistributionItem[];
}

export type SameNameStatus = "normal" | "pending" | "confirmed";

export interface CandidateRankingItem {
  rank: number;
  candidate_name: string;
  candidate_org_title: string;
  reserve_categories: string[];
  recommender_count: number;
  overall_average?: number | null;
  same_name_status: SameNameStatus;
  latest_created_at: string;
}

export interface RecommenderRankingItem {
  rank: number;
  recommender_name: string;
  recommender_org_title: string;
  record_count: number;
  candidate_count: number;
  overall_average?: number | null;
}

export interface ProblemCandidateItem {
  rank: number;
  candidate_name: string;
  candidate_org_title: string;
  issue_count: number;
  same_name_status: SameNameStatus;
  missing_qualitative_count: number;
  missing_quantitative_count: number;
}

export interface DataQualitySummary {
  pending_same_name_count: number;
  confirmed_same_name_count: number;
  missing_qualitative_count: number;
  missing_quantitative_count: number;
  problem_candidates: ProblemCandidateItem[];
}

export interface ReportOverviewResponse {
  reserve_category_options: string[];
  overview_cards: OverviewCardMetric[];
  ability_overview: AbilityReportItem[];
  candidate_ranking: CandidateRankingItem[];
  recommender_ranking: RecommenderRankingItem[];
  data_quality: DataQualitySummary;
}

export type CandidateAiSummaryStatus = "not_generated" | "stale" | "ready" | "error";

export interface CandidateAiAbilitySummary {
  has_enough_text: boolean;
  strengths: string;
  risks: string;
  conclusion: string;
}

export interface CandidateAiOverallSummary {
  has_enough_text: boolean;
  strengths: string;
  risks: string;
  recommendation: string;
}

export interface CandidateAiSummaryPayload {
  prof: CandidateAiAbilitySummary;
  comp: CandidateAiAbilitySummary;
  innov: CandidateAiAbilitySummary;
  manage: CandidateAiAbilitySummary;
  title: CandidateAiAbilitySummary;
  exp: CandidateAiAbilitySummary;
  overall: CandidateAiOverallSummary;
}

export interface CandidateAiSummaryResponse {
  status: CandidateAiSummaryStatus;
  enabled: boolean;
  candidate_name: string;
  candidate_org_title: string;
  latest_record_id: number;
  is_stale: boolean;
  generated_at?: string | null;
  model_name?: string | null;
  error_message?: string | null;
  summary?: CandidateAiSummaryPayload | null;
}

export interface MutationResultResponse {
  message: string;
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
