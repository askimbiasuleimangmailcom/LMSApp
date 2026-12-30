import * as FileSystem from 'expo-file-system/legacy';
import { ApiError, apiRequest, uploadLearningFile } from './api';
import {
  claimNextOfflineDraft,
  clearOfflineCourseData,
  completeOfflineDraft,
  failOfflineDraft,
  retryOfflineDraft,
  type OfflineDraft,
} from './offlineStore';

const permanentStatusCodes = new Set([400, 401, 403, 404, 409, 413, 415, 422]);

const getErrorMessage = (error: unknown) => (
  error instanceof Error ? error.message : 'The offline item could not be synchronized.'
);

const sendDraft = async (draft: OfflineDraft, token: string) => {
  if (draft.kind === 'discussion') {
    const response = await apiRequest<{ post: { _id: string } }>(
      '/learning-tools/discussions',
      {
        method: 'POST',
        token,
        body: {
          courseId: draft.courseId,
          parentId: draft.parentId,
          content: draft.content,
          clientMutationId: draft.mutationId,
        },
      },
    );
    return response.post._id;
  }

  const endpoint = `/learning-tools/assignments/${encodeURIComponent(draft.targetId)}/submissions`;
  const parameters = {
    text: draft.content,
    clientMutationId: draft.mutationId,
  };
  if (!draft.fileUri) {
    const response = await apiRequest<{ submission: { _id: string } }>(endpoint, {
      method: 'POST',
      token,
      body: parameters,
    });
    return response.submission._id;
  }

  const file = await FileSystem.getInfoAsync(draft.fileUri);
  if (!file.exists) throw new Error('The saved assignment attachment is missing from this device.');
  const response = await uploadLearningFile<{ submission: { _id: string } }>(
    endpoint,
    draft.fileUri,
    token,
    parameters,
  );
  return response.submission._id;
};

export const syncPendingDrafts = async (accountId: string, token: string) => {
  let sentCount = 0;
  const revokedCourseIds: string[] = [];
  while (true) {
    const draft = await claimNextOfflineDraft(accountId);
    if (!draft) return { sentCount, revokedCourseIds };

    if (
      draft.kind === 'assignment' &&
      draft.dueAt !== null &&
      draft.dueAt <= Date.now() &&
      draft.attempts === 1
    ) {
      await failOfflineDraft(accountId, draft.id, 'The assignment deadline passed before this item was sent.');
      continue;
    }

    try {
      const serverId = await sendDraft(draft, token);
      await completeOfflineDraft(accountId, draft.id, serverId);
      sentCount += 1;
    } catch (error) {
      const message = getErrorMessage(error);
      if (error instanceof ApiError && permanentStatusCodes.has(error.status)) {
        await failOfflineDraft(accountId, draft.id, message);
        if (error.status === 403) {
          await clearOfflineCourseData(accountId, draft.courseId);
          revokedCourseIds.push(draft.courseId);
        }
        if (error.status === 401 || error.status === 403) return { sentCount, revokedCourseIds };
      } else {
        await retryOfflineDraft(accountId, draft, message);
        return { sentCount, revokedCourseIds };
      }
    }
  }
};
