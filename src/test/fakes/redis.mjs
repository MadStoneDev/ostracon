// Valkey: counts requests per key (no clock); `down` makes every call fail.
import fake from "./state.mjs";
export function getRedis() {
  return {
    async eval(_script, _n, key, limit) {
      if (fake.redis.down) throw new Error("connect ECONNREFUSED");
      const count = fake.redis.counts.get(key) ?? 0;
      if (count < Number(limit)) {
        fake.redis.counts.set(key, count + 1);
        return [1, Number(limit) - count - 1];
      }
      return [0, 0];
    },
  };
}
