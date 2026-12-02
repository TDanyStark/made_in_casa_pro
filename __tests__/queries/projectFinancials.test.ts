// S1, S4, S5: SQL behind project financials.
jest.mock('@/lib/db', () => ({ db: { execute: jest.fn() } }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/queries/projectCosts', () => ({ getProjectCostsTotal: jest.fn() }));

import { db } from '@/lib/db';
import { getProjectFinancials, updateProjectSalePrice } from '@/lib/queries/projectFinancials';
import { getProjectCostsTotal } from '@/lib/queries/projectCosts';

const mockExecute = db.execute as jest.MockedFunction<typeof db.execute>;
const res = (rows: Record<string, unknown>[], rowsAffected = rows.length) =>
  ({ rows, columns: [], columnTypes: [], rowsAffected, toJSON: () => ({}) }) as never;

const mockCostsTotal = getProjectCostsTotal as jest.MockedFunction<typeof getProjectCostsTotal>;

beforeEach(() => {
  jest.clearAllMocks();
  mockCostsTotal.mockResolvedValue({ total: 0, by_category: [] });
});

describe('getProjectFinancials()', () => {
  it('returns null when the project does not exist', async () => {
    mockExecute.mockResolvedValueOnce(res([]));
    expect(await getProjectFinancials(9)).toBeNull();
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockCostsTotal).not.toHaveBeenCalled();
  });

  const anaRow = {
    assigned_user_id: 1, assigned_user_name: 'Ana', assignee_is_internal: 1, assignee_monthly_salary: '9900000', weekly_work_hours: null,
    status: 'completed', progress_minutes: 60, completion_hourly_rate: '300', completion_cost: null, accepted_quote_price: null,
  };
  const versionRows = [{ id: '4', version_number: '1' }, { id: 7, version_number: 2 }];

  it('reads frozen rates, external prices and accepted quotes of the project tasks', async () => {
    mockExecute
      .mockResolvedValueOnce(res([{ sale_price: '1000.00' }]))
      .mockResolvedValueOnce(res(versionRows))
      .mockResolvedValueOnce(res([anaRow]));
    const r = await getProjectFinancials(9);
    const sql = (mockExecute.mock.calls[2][0] as { sql: string; args: unknown[] });
    expect(sql.sql).toContain('pt.completion_hourly_rate');
    expect(sql.sql).toContain("tq.status = 'accepted'");
    expect(sql.sql).not.toContain('pt.adjustment_id');
    expect(sql.args).toEqual([9]);
    expect(r).toMatchObject({ sale_price: 1000, internal_cost: 300, margin: 700, adjustment_id: null });
  });

  // S11, S13: unfinished internal work at the current salary and month; completed keeps its frozen rate.
  it('costs unfinished internal work with the current monthly salary over the current month minutes', async () => {
    jest.useFakeTimers({ now: new Date('2026-03-10T15:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    try {
      mockExecute
        .mockResolvedValueOnce(res([{ sale_price: null }]))
        .mockResolvedValueOnce(res([]))
        .mockResolvedValueOnce(res([
          anaRow,
          { ...anaRow, status: 'in_progress', progress_minutes: 60, completion_hourly_rate: null, assignee_monthly_salary: '5040000' },
        ]));
      const r = await getProjectFinancials(9);
      const sql = (mockExecute.mock.calls[2][0] as { sql: string }).sql;
      expect(sql).toContain('u.monthly_salary');
      expect(sql).toContain("key = 'weekly_work_hours'");
      expect(sql).not.toContain('u.hourly_rate');
      // March 2026: 21 days x 504 min = 10584 -> 28571.43/h; frozen task keeps 300/h.
      expect(r?.internal_cost).toBeCloseTo(300 + 28571.43, 2);
    } finally {
      jest.useRealTimers();
    }
  });

  // S9: versions list and version filter.
  it('lists the project versions ordered by version number', async () => {
    mockExecute
      .mockResolvedValueOnce(res([{ sale_price: null }]))
      .mockResolvedValueOnce(res(versionRows))
      .mockResolvedValueOnce(res([]));
    const r = await getProjectFinancials(9);
    const sql = (mockExecute.mock.calls[1][0] as { sql: string; args: unknown[] });
    expect(sql.sql).toContain('FROM project_adjustments');
    expect(sql.sql).toContain('ORDER BY version_number');
    expect(sql.args).toEqual([9]);
    expect(r?.versions).toEqual([{ id: 4, version_number: 1 }, { id: 7, version_number: 2 }]);
  });

  it('filters the tasks by version and hides the project-level margin', async () => {
    mockExecute
      .mockResolvedValueOnce(res([{ sale_price: '1000.00' }]))
      .mockResolvedValueOnce(res(versionRows))
      .mockResolvedValueOnce(res([anaRow]));
    const r = await getProjectFinancials(9, 7);
    const sql = (mockExecute.mock.calls[2][0] as { sql: string; args: unknown[] });
    expect(sql.sql).toContain('pt.adjustment_id = $2');
    expect(sql.args).toEqual([9, 7]);
    expect(r).toMatchObject({
      sale_price: 1000, internal_cost: 300, total_cost: 300, margin: null, adjustment_id: 7,
      versions: [{ id: 4, version_number: 1 }, { id: 7, version_number: 2 }],
    });
  });
});

// project-costs S4, S5: associated costs count in the investment, filtered like tasks.
describe('getProjectFinancials() associated costs', () => {
  const anaRow = {
    assigned_user_id: 1, assigned_user_name: 'Ana', assignee_is_internal: 1, assignee_monthly_salary: '9900000', weekly_work_hours: null,
    status: 'completed', progress_minutes: 60, completion_hourly_rate: '300', completion_cost: null, accepted_quote_price: null,
  };
  const versionRows = [{ id: 4, version_number: 1 }, { id: 7, version_number: 2 }];
  const costs = { total: 150, by_category: [{ category_id: 2, category_name: 'Herramientas', total: 150 }] };

  it('reads the associated costs of every version when no version is selected', async () => {
    mockExecute
      .mockResolvedValueOnce(res([{ sale_price: '1000.00' }]))
      .mockResolvedValueOnce(res(versionRows))
      .mockResolvedValueOnce(res([anaRow]));
    mockCostsTotal.mockResolvedValue(costs);
    const r = await getProjectFinancials(9);
    expect(mockCostsTotal).toHaveBeenCalledWith(9, null);
    expect(r).toMatchObject({
      internal_cost: 300, associated_cost: 150, total_cost: 450, margin: 550, adjustment_id: null,
      associated_by_category: [{ category_id: 2, name: 'Herramientas', cost: 150 }],
    });
  });

  it('passes the selected version to the associated costs and keeps the margin null', async () => {
    mockExecute
      .mockResolvedValueOnce(res([{ sale_price: '1000.00' }]))
      .mockResolvedValueOnce(res(versionRows))
      .mockResolvedValueOnce(res([anaRow]));
    mockCostsTotal.mockResolvedValue(costs);
    const r = await getProjectFinancials(9, 7);
    expect(mockCostsTotal).toHaveBeenCalledWith(9, 7);
    expect(r).toMatchObject({ associated_cost: 150, total_cost: 450, margin: null, adjustment_id: 7 });
  });

  it('returns zero associated cost when the project has none', async () => {
    mockExecute
      .mockResolvedValueOnce(res([{ sale_price: '1000.00' }]))
      .mockResolvedValueOnce(res(versionRows))
      .mockResolvedValueOnce(res([anaRow]));
    const r = await getProjectFinancials(9);
    expect(r).toMatchObject({ associated_cost: 0, associated_by_category: [], total_cost: 300, margin: 700 });
  });
});

describe('updateProjectSalePrice()', () => {
  it('updates sale_price and reports whether the project exists', async () => {
    mockExecute.mockResolvedValueOnce(res([{ id: 9 }]));
    expect(await updateProjectSalePrice(9, 2500)).toBe(true);
    expect(mockExecute.mock.calls[0][0]).toEqual(expect.objectContaining({
      sql: expect.stringContaining('SET sale_price = $2'),
      args: [9, 2500],
    }));
    mockExecute.mockResolvedValueOnce(res([]));
    expect(await updateProjectSalePrice(9, null)).toBe(false);
  });
});

describe('getProjectMargins', () => {
  it('computes each margin from one task query and the associated costs', async () => {
    const { getProjectMargins } = await import('@/lib/queries/projectFinancials');
    mockExecute.mockReset();
    mockExecute
      .mockResolvedValueOnce({
        rows: [
          { id: '1', title: 'A', sale_price: '1000', associated_cost: '100' },
          { id: '2', title: 'B', sale_price: '500', associated_cost: '0' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            project_id: '1', assigned_user_id: 3, assigned_user_name: 'Ana', assignee_is_internal: 1,
            assignee_monthly_salary: null, weekly_work_hours: null, status: 'completed',
            progress_minutes: 120, completion_hourly_rate: '150', completion_cost: null, accepted_quote_price: null,
          },
        ],
      });

    const margins = await getProjectMargins("p.status IN ('active')");

    expect(margins).toEqual([
      { project_id: 1, title: 'A', margin: 600 },
      { project_id: 2, title: 'B', margin: 500 },
    ]);
    expect(mockExecute).toHaveBeenCalledTimes(2);
    for (const [call] of mockExecute.mock.calls) {
      expect((call as { sql: string }).sql).toContain("p.sale_price IS NOT NULL AND p.status IN ('active')");
    }
    expect((mockExecute.mock.calls[1][0] as { sql: string }).sql).toContain("tq.status = 'accepted'");
  });

  it('skips the task query when no project matches', async () => {
    const { getProjectMargins } = await import('@/lib/queries/projectFinancials');
    mockExecute.mockReset();
    mockExecute.mockResolvedValueOnce({ rows: [] });

    expect(await getProjectMargins('TRUE')).toEqual([]);
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });
});
