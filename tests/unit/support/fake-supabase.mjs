// Cliente Supabase falso para testar Edge Functions sem rede.
// Cada teste define globalThis.__sb = { user, resolve(op) } onde op descreve a
// consulta ({ table, action, filters, payload, single, head, key }) e resolve
// devolve { data, error, count }. Todas as operações ficam em __sb.log.

class Query {
  constructor(state, table) {
    this.s = state;
    this.op = { table, action: 'select', columns: null, filters: [], payload: null, single: false, head: false, count: null, returning: false };
  }
  select(columns, opts) {
    if (this.op.action === 'select') this.op.columns = columns ?? '*';
    else this.op.returning = true;
    if (opts?.head) this.op.head = true;
    if (opts?.count) this.op.count = opts.count;
    return this;
  }
  insert(payload) { this.op.action = 'insert'; this.op.payload = payload; return this; }
  update(payload) { this.op.action = 'update'; this.op.payload = payload; return this; }
  upsert(payload) { this.op.action = 'upsert'; this.op.payload = payload; return this; }
  delete() { this.op.action = 'delete'; return this; }
  single() { this.op.single = true; return this; }
  maybeSingle() { this.op.single = true; return this; }
  limit(n) { this.op.filters.push(['limit', n]); return this; }
  order(c, o) { this.op.filters.push(['order', c, o]); return this; }
  then(ok, fail) {
    const st = globalThis.__sb;
    st.log.push({ ...this.op, key: this.s.key });
    let r;
    try { r = (st.resolve && st.resolve(this.op, this.s)) || {}; } catch (e) { return Promise.reject(e).then(ok, fail); }
    return Promise.resolve({ data: r.data ?? null, error: r.error ?? null, count: r.count ?? null }).then(ok, fail);
  }
}
for (const m of ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'or', 'is', 'like', 'ilike', 'match', 'contains', 'filter', 'not']) {
  Query.prototype[m] = function (...args) { this.op.filters.push([m, ...args]); return this; };
}

export function createClient(url, key, opts = {}) {
  const state = { url, key, authHeader: opts?.global?.headers?.Authorization ?? null };
  return {
    auth: {
      async getUser() {
        const st = globalThis.__sb;
        st.log.push({ table: 'auth', action: 'getUser', authHeader: state.authHeader });
        const u = st.user ?? null;
        return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'no user' } };
      },
    },
    from(table) { return new Query(state, table); },
  };
}

export function resetSb(over = {}) {
  globalThis.__sb = { user: null, resolve: () => ({}), log: [], ...over };
  return globalThis.__sb;
}
