/**
 * Imperative entry point for merge-workspace AI summaries.
 */
public with sharing class MergeAiSummaryController {

    @AuraEnabled
    public static String generateMergeAiSummary(
        Id comparisonId,
        Id deploymentPlanId,
        String requestJson
    ) {
        return MergeAiSummaryService.generateMergeAiSummary(
            comparisonId,
            deploymentPlanId,
            requestJson
        );
    }
}