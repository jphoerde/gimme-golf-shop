// Globais do app.js usadas dentro de page.evaluate / waitForFunction.
// (O app é um script clássico: funções e constantes de topo são globais.)
declare const STORE: any;
declare const SELLERS: any[];
declare const ALL_PRODUCTS: any[];
declare function render(): void;
declare function productById(id: string): any;
declare const __pidCounters: Record<string, number>;
declare function newProductId(prefix: string, sellerId: string): string;
declare function productName(p: any): string;
