import axios from "axios";
import type {
  CandidateAiSummaryResponse,
  CandidateSummaryListResponse,
  CandidateSummaryStatsResponse,
  MutationResultResponse,
  ReportOverviewResponse,
  RecommendationDetail,
  RecommendationListResponse,
  RecommendationStatsResponse,
  UploadBatchDetail,
  UploadBatchListResponse,
  UploadResponse,
  UploadStatsResponse,
} from "../types/api";

const client = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "",
});

export async function uploadWorkbook(file: File) {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await client.post<UploadResponse>("/api/uploads", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function getUploadStats() {
  const { data } = await client.get<UploadStatsResponse>("/api/uploads/stats/summary");
  return data;
}

export async function getUploadBatches(params: Record<string, unknown>) {
  const { data } = await client.get<UploadBatchListResponse>("/api/uploads", { params });
  return data;
}

export async function getBatchDetail(batchId: string | number) {
  const { data } = await client.get<UploadBatchDetail>(`/api/uploads/${batchId}`);
  return data;
}

export async function getRecommendations(params: Record<string, unknown>) {
  const { data } = await client.get<RecommendationListResponse>("/api/recommendations", { params });
  return data;
}

export async function getRecommendationStats() {
  const { data } = await client.get<RecommendationStatsResponse>("/api/recommendations/stats");
  return data;
}

export async function getCandidateSummaries(params: Record<string, unknown>) {
  const { data } = await client.get<CandidateSummaryListResponse>("/api/recommendations/candidate-summaries", {
    params,
  });
  return data;
}

export async function getCandidateSummaryStats() {
  const { data } = await client.get<CandidateSummaryStatsResponse>("/api/recommendations/candidate-summaries/stats");
  return data;
}

export async function getReportOverview(params: { reserve_category?: string }) {
  const { data } = await client.get<ReportOverviewResponse>("/api/recommendations/reports/overview", { params });
  return data;
}

export async function getCandidateAiSummary(recordId: string | number) {
  const { data } = await client.get<CandidateAiSummaryResponse>(
    `/api/recommendations/candidate-summaries/${recordId}/ai-summary`,
  );
  return data;
}

export async function generateCandidateAiSummary(recordId: string | number) {
  const { data } = await client.post<CandidateAiSummaryResponse>(
    `/api/recommendations/candidate-summaries/${recordId}/ai-summary`,
  );
  return data;
}

export async function regenerateCandidateAiSummary(recordId: string | number) {
  const { data } = await client.post<CandidateAiSummaryResponse>(
    `/api/recommendations/candidate-summaries/${recordId}/ai-summary/regenerate`,
  );
  return data;
}

export async function updateCandidateSummaryOrgTitle(payload: {
  record_ids: number[];
  candidate_name: string;
  current_candidate_org_title: string;
  next_candidate_org_title: string;
}) {
  const { data } = await client.patch<MutationResultResponse>("/api/recommendations/candidate-summaries/org-title", payload);
  return data;
}

export async function confirmCandidateSummarySameName(payload: {
  candidate_name: string;
  org_titles: string[];
}) {
  const { data } = await client.post<MutationResultResponse>("/api/recommendations/candidate-summaries/confirm-same-name", payload);
  return data;
}

export async function getRecommendationDetail(recordId: string | number) {
  const { data } = await client.get<RecommendationDetail>(`/api/recommendations/${recordId}`);
  return data;
}

export function buildExportUrl<T extends object>(params: T) {
  const searchParams = new URLSearchParams();
  Object.entries(params as Record<string, unknown>).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  return `/api/recommendations/export?${searchParams.toString()}`;
}

export function buildCandidateSummaryExportUrl<T extends object>(params: T) {
  const searchParams = new URLSearchParams();
  Object.entries(params as Record<string, unknown>).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  return `/api/recommendations/candidate-summaries/export?${searchParams.toString()}`;
}

export async function deleteUploadBatch(batchId: string | number) {
  await client.delete(`/api/uploads/${batchId}`);
}
