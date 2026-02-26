/**
 * captionUtils 单元测试 + 属性测试
 * 使用 vitest 作为测试框架，fast-check 进行属性测试
 */
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { isValidCaption, findActiveCaption, type Caption } from "./captionUtils";

// ─────────────────────────────────────────────
// isValidCaption 单元测试
// ─────────────────────────────────────────────
describe("isValidCaption", () => {
  it("合法条目应返回 true", () => {
    expect(isValidCaption({ text: "你好", startMs: 0, endMs: 1000 })).toBe(true);
  });

  it("text 为空字符串时应返回 false", () => {
    expect(isValidCaption({ text: "", startMs: 0, endMs: 1000 })).toBe(false);
  });

  it("缺少 text 字段时应返回 false", () => {
    expect(isValidCaption({ startMs: 0, endMs: 1000 })).toBe(false);
  });

  it("startMs 为字符串时应返回 false", () => {
    expect(isValidCaption({ text: "hi", startMs: "0", endMs: 1000 })).toBe(false);
  });

  it("endMs 为 null 时应返回 false", () => {
    expect(isValidCaption({ text: "hi", startMs: 0, endMs: null })).toBe(false);
  });

  it("传入 null 时应返回 false", () => {
    expect(isValidCaption(null)).toBe(false);
  });

  it("传入原始字符串时应返回 false", () => {
    expect(isValidCaption("hello")).toBe(false);
  });
});

// ─────────────────────────────────────────────
// findActiveCaption 单元测试
// ─────────────────────────────────────────────
describe("findActiveCaption", () => {
  const captions: Caption[] = [
    { text: "第一条", startMs: 0, endMs: 1000 },
    { text: "第二条", startMs: 1000, endMs: 2000 },
  ];

  it("currentMs 在范围内时返回对应字幕", () => {
    expect(findActiveCaption(captions, 500)).toEqual({ text: "第一条", startMs: 0, endMs: 1000 });
  });

  it("currentMs 等于 startMs 时（含）应匹配", () => {
    expect(findActiveCaption(captions, 0)).toEqual({ text: "第一条", startMs: 0, endMs: 1000 });
  });

  it("currentMs 等于 endMs 时（不含）不应匹配该条", () => {
    // currentMs=1000 不在第一条范围内，但在第二条范围内
    expect(findActiveCaption(captions, 1000)).toEqual({ text: "第二条", startMs: 1000, endMs: 2000 });
  });

  it("currentMs 不在任何范围内时返回 null", () => {
    expect(findActiveCaption(captions, 5000)).toBeNull();
  });

  it("空数组时返回 null", () => {
    expect(findActiveCaption([], 500)).toBeNull();
  });

  it("多条重叠时返回 startMs 最大的一条", () => {
    const overlapping: Caption[] = [
      { text: "早", startMs: 0, endMs: 3000 },
      { text: "晚", startMs: 1000, endMs: 3000 },
    ];
    expect(findActiveCaption(overlapping, 1500)).toEqual({ text: "晚", startMs: 1000, endMs: 3000 });
  });
});

// ─────────────────────────────────────────────
// 属性测试（fast-check）
// ─────────────────────────────────────────────

/** 生成合法 Caption 的 Arbitrary */
const validCaptionArb = fc.record({
  text: fc.string({ minLength: 1 }),
  startMs: fc.integer({ min: 0, max: 100_000 }),
  endMs: fc.integer({ min: 1, max: 200_000 }),
});

/** 生成无效条目的 Arbitrary（多种无效形式） */
const invalidItemArb = fc.oneof(
  fc.constant(null),
  fc.constant({}),
  fc.constant({ text: "", startMs: 0, endMs: 1000 }),
  fc.record({ text: fc.constant("hi"), startMs: fc.string(), endMs: fc.integer() }),
  fc.record({ text: fc.constant("hi"), startMs: fc.integer(), endMs: fc.string() }),
  fc.integer(),
  fc.boolean(),
);

// ── 子任务 1.1：属性 4 - 无效条目过滤 ──────────────
describe("属性测试 - 属性 4：无效条目过滤", () => {
  /**
   * **Validates: Requirements 1.4, 1.5**
   * Feature: video-captions, Property 4: 无效条目过滤
   *
   * 对于任意混合了有效和无效条目的数组，
   * isValidCaption 过滤后的结果必须只包含同时满足以下条件的条目：
   * text 为非空字符串、startMs 为数值、endMs 为数值。
   */
  it("过滤后只保留合法 Caption 条目", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(validCaptionArb, invalidItemArb)),
        (items) => {
          const filtered = items.filter(isValidCaption);
          // 所有保留的条目都必须是合法 Caption
          return filtered.every(
            (c) =>
              typeof c.text === "string" &&
              c.text.length > 0 &&
              typeof c.startMs === "number" &&
              typeof c.endMs === "number"
          );
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ── 子任务 1.2：属性 1、2、3、5 ─────────────────────
describe("属性测试 - 属性 1：激活字幕时间范围包含性", () => {
  /**
   * **Validates: Requirements 2.1**
   * Feature: video-captions, Property 1: 激活字幕时间范围包含性
   *
   * 对于任意 Caption 数组和任意 currentMs，
   * findActiveCaption 返回的字幕（若非 null）其 startMs <= currentMs < endMs。
   */
  it("返回的字幕时间范围必须包含 currentMs", () => {
    fc.assert(
      fc.property(
        fc.array(validCaptionArb),
        fc.integer({ min: 0, max: 200_000 }),
        (captions, currentMs) => {
          const result = findActiveCaption(captions, currentMs);
          if (result === null) return true;
          return result.startMs <= currentMs && currentMs < result.endMs;
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe("属性测试 - 属性 2：无匹配时返回 null", () => {
  /**
   * **Validates: Requirements 2.2**
   * Feature: video-captions, Property 2: 无匹配时返回 null
   *
   * 若 currentMs 不在任何条目的 [startMs, endMs) 范围内，
   * findActiveCaption 必须返回 null。
   */
  it("currentMs 不在任何范围内时返回 null", () => {
    fc.assert(
      fc.property(
        fc.array(validCaptionArb),
        (captions) => {
          // 找一个确保不在任何范围内的 currentMs（取所有 endMs 的最大值 + 1）
          const maxEnd = captions.reduce((m, c) => Math.max(m, c.endMs), -1);
          const currentMs = maxEnd + 1;
          return findActiveCaption(captions, currentMs) === null;
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe("属性测试 - 属性 3：重叠时选取最新字幕", () => {
  /**
   * **Validates: Requirements 2.3**
   * Feature: video-captions, Property 3: 重叠时选取最新字幕
   *
   * 对于包含时间范围重叠条目的数组，
   * findActiveCaption 在重叠区间内必须返回 startMs 最大的条目。
   */
  it("多条重叠时返回 startMs 最大的条目", () => {
    fc.assert(
      fc.property(
        // 生成至少两条有重叠的字幕
        fc.integer({ min: 0, max: 50_000 }).chain((start1) =>
          fc.integer({ min: start1 + 1, max: start1 + 10_000 }).chain((start2) =>
            fc.integer({ min: Math.max(start1, start2) + 1, max: start1 + 20_000 }).map((end) => {
              const c1: Caption = { text: "早", startMs: start1, endMs: end };
              const c2: Caption = { text: "晚", startMs: start2, endMs: end };
              // 在两者重叠区间内取一个点
              const currentMs = start2; // start2 >= start1，且 start2 < end
              return { captions: [c1, c2], currentMs };
            })
          )
        ),
        ({ captions, currentMs }) => {
          const result = findActiveCaption(captions, currentMs);
          if (result === null) return true; // 若无匹配则跳过（理论上不会）
          // 结果的 startMs 应是所有匹配条目中最大的
          const allActive = captions.filter(
            (c) => c.startMs <= currentMs && currentMs < c.endMs
          );
          const maxStart = Math.max(...allActive.map((c) => c.startMs));
          return result.startMs === maxStart;
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe("属性测试 - 属性 5：空数组安全性", () => {
  /**
   * **Validates: Requirements 2.2（边界情况）**
   * Feature: video-captions, Property 5: 空数组安全性
   *
   * 对于任意 currentMs，当 Caption 数组为空时，
   * findActiveCaption 必须返回 null。
   */
  it("空数组时始终返回 null", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -100_000, max: 100_000 }),
        (currentMs) => findActiveCaption([], currentMs) === null
      ),
      { numRuns: 100 }
    );
  });
});
