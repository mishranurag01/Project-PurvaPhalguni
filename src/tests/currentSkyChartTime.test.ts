import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getLocalDateTimeForOffset } from '../services/jhoraApiClient';

describe('Current-sky local date/time conversion', () => {
  it('rolls forward to the next local date at midnight', () => {
    assert.deepEqual(
      getLocalDateTimeForOffset(new Date('2026-10-23T18:30:00.000Z'), 5.5),
      { date: '2026-10-24', time: '00:00:00' }
    );
  });

  it('supports fractional time-zone offsets without dropping minutes', () => {
    assert.deepEqual(
      getLocalDateTimeForOffset(new Date('2026-10-23T18:15:00.000Z'), 5.5),
      { date: '2026-10-23', time: '23:45:00' }
    );
  });

  it('rolls backward to the previous local date for negative offsets', () => {
    assert.deepEqual(
      getLocalDateTimeForOffset(new Date('2026-01-01T01:15:00.000Z'), -5),
      { date: '2025-12-31', time: '20:15:00' }
    );
  });

  it('rejects an invalid time-zone offset instead of sending a malformed request', () => {
    assert.throws(
      () => getLocalDateTimeForOffset(new Date('2026-10-23T18:30:00.000Z'), Number.NaN),
      /Invalid location time-zone offset/
    );
  });
});
