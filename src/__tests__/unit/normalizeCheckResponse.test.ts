import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeCheckResponse } from '../../lib/normalizeCheckResponse';

describe('normalizeCheckResponse', () => {
  it('should add object_name and strip session fields from success response', () => {
    const lowLevelResult = {
      isError: false,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            success: true,
            class_name: 'ZCL_TEST',
            check_result: {
              success: true,
              status: 'processed',
              errors: [],
              warnings: [],
              info: [],
              total_messages: 0,
              has_errors: false,
              has_warnings: false,
              message: '',
            },
            message: 'Class ZCL_TEST has no syntax errors',
          }),
        },
      ],
    };

    const result = normalizeCheckResponse(lowLevelResult, 'ZCL_TEST');

    assert.equal(result.isError, false);
    const data = JSON.parse(result.content[0].text);
    assert.equal(data.object_name, 'ZCL_TEST');
    assert.equal(data.class_name, 'ZCL_TEST');
    assert.equal(data.success, true);
    assert.notEqual(data.check_result, undefined);
    assert.notEqual(data.message, undefined);
  });

  it('should pass through error responses unchanged', () => {
    const errorResult = {
      isError: true,
      content: [{ type: 'text' as const, text: 'Error: Class not found' }],
    };

    const result = normalizeCheckResponse(errorResult, 'ZCL_TEST');

    assert.equal(result, errorResult);
  });

  it('should pass through non-JSON responses unchanged', () => {
    const nonJsonResult = {
      isError: false,
      content: [{ type: 'text' as const, text: 'not valid json' }],
    };

    const result = normalizeCheckResponse(nonJsonResult, 'ZCL_TEST');

    assert.equal(result, nonJsonResult);
  });
});
