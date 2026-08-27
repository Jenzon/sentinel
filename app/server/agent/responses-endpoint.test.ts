import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveResponsesBaseUrl } from './responses-endpoint.ts';

describe('resolveResponsesBaseUrl', () => {
  it('resolves the MLflow Responses path against the workspace host', () => {
    assert.equal(
      resolveResponsesBaseUrl(
        'https://fe-sandbox-serverless-sandbox-dg1q8h.cloud.databricks.com/',
        '/ai-gateway/mlflow/v1/responses',
      ),
      'https://fe-sandbox-serverless-sandbox-dg1q8h.cloud.databricks.com/ai-gateway/mlflow/v1',
    );
  });

  it('accepts an absolute Responses URL and strips the terminal route', () => {
    assert.equal(
      resolveResponsesBaseUrl(
        'https://unused.example.com',
        'https://workspace.example.com/ai-gateway/mlflow/v1/responses',
      ),
      'https://workspace.example.com/ai-gateway/mlflow/v1',
    );
  });
});
