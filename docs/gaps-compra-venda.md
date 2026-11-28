# Gaps: fluxos de compra e venda

Auditoria executada em 2026-11-28. Prova, inventário, mapa de fluxo e modelo de dados proposto.

---

## 1. Prova: sem estado compartilhado

Teste Playwright com dois contextos de browser isolados:
- Contexto A faz login como "joao" e insere um produto com brand `TEST_BRAND` no STORE + localStorage.
- Contexto B (novo perfil, localStorage separado) busca esse produto.

**Resultado:** Contexto B vê 0 ocorrências de `TEST_BRAND`. ✅

**Conclusão:** o site é 100% front-end. Não existe servidor de aplicação. Cada visitante tem seu próprio estado em `localStorage`. Um anúncio criado por um usuário nunca aparece para outro.

---

## 2. Inventário do que é simulado

### Estado global (`STORE` + `localStorage`)

| Item | Arquivo/função | Substituto real | Fase |
|------|---------------|-----------------|------|
| Usuários demo (SELLERS, buildExtraUsers) | `index.html:1270` | `profiles` no Supabase + Supabase Auth | 1 |
| Produtos demo (ALL_PRODUCTS, TACOS, BOLAS, SAPATOS) | `index.html:1428` | Tabela `products` no Supabase | 1 |
| Perguntas demo (QUESTIONS) | `index.html:1441` | Tabela `questions` | 3 |
| Ofertas demo (OFFERS) | `index.html:1455` | Tabela `offers` | 3 |
| Pedidos demo (buildSeedOrders) | `index.html:1464` | Tabela `orders` | 3 |
| Denúncias demo (buildSeedReports) | `index.html:1290` | Tabela `reports` | 3 |
| Auditoria admin (STORE.adminLog) | `index.html:4687` | Tabela `admin_audit_log` | 1 |
| Login de demonstração (quick-login) | `index.html:4291` | Remover; Supabase Auth real | 1 |
| Reset de dados de demonstração | `index.html:1662` | Remover em produção | 1 |
| Configurações (STORE.settings.feeRate) | `index.html:1612` | Tabela `settings` | 1 |

### Autenticação
| Funcionalidade | Estado atual | Substituto | Fase |
|---|---|---|---|
| Login real | Supabase Auth (implementado) | — | ✅ |
| Cadastro real | Supabase Auth (implementado) | — | ✅ |
| Confirmação de e-mail | Supabase padrão (sem template customizado) | Template próprio + provedor de e-mail | 4 |
| Recuperação de senha | Supabase padrão | Template próprio + provedor de e-mail | 4 |
| Login de demonstração | Hardcoded no HTML | Remover | 1 |

### Pagamento
| Funcionalidade | Estado atual | Substituto | Fase |
|---|---|---|---|
| Checkout | 4 etapas com formulário fake | PaymentProvider real | 6 |
| PIX | Campo de texto, sem QR real | Gateway real (PIX dinâmico) | 6 |
| Cartão de crédito | Campos coletados no navegador sem envio | Formulário seguro do gateway (tokenização) | 6 |
| Confirmação de pagamento | Clique manual no demo | Webhook do gateway | 6 |
| Custódia e liberação | Lógica local com timer de 48h fake | Retenção programada no gateway | 6 |
| Reembolso | Muda status no STORE | Estorno via API do gateway | 6 |

### Frete e logística
| Funcionalidade | Estado atual | Substituto | Fase |
|---|---|---|---|
| Cotação de frete | FREIGHT_OPTIONS hardcoded (Padrão R$18, Expresso R$32) | ShippingProvider (Correios ou tabela manual) | 5 |
| Etiqueta de postagem | Inexistente | Pré-postagem via API Correios | 5 |
| Código de rastreio | Informado pelo vendedor, mock de eventos | Consulta periódica à API Correios | 5 |
| Eventos de rastreio | MockCorreiosTrackingService + MOCK_JOURNEY | CorreiosTrackingService real | 5 |

### E-mail
| Funcionalidade | Estado atual | Substituto | Fase |
|---|---|---|---|
| Todos os e-mails | "simulado neste protótipo" (toast fake) | EmailProvider + templates | 4 |
| Confirmação de conta | Supabase padrão | Template próprio | 4 |

### Fotos
| Funcionalidade | Estado atual | Substituto | Fase |
|---|---|---|---|
| Upload de foto | readAndResizeImage → data URL em base64 no STORE | Supabase Storage | 1 |
| Exibição de foto | Tag `<img src="data:...">` ou imagem demo do /img/ | URL pública do Supabase Storage | 1 |

---

## 3. Mapa dos fluxos

### Fluxo: Vender

| Passo | Estado | Observação |
|---|---|---|
| Cadastrar conta | ✅ Funciona (Supabase Auth) | Confirmação de e-mail usa remetente padrão do Supabase |
| Preencher perfil (cidade, estado, bio) | ✅ Funciona (grava em `profiles`) | |
| Criar anúncio (wizard de 7 etapas) | ⚠️ Simulado | Fotos em base64 no STORE; dados gravados em `products` no Supabase quando usuário real |
| Publicar anúncio | ⚠️ Parcial | Grava no Supabase mas sem moderação; fotos como data URL |
| Receber pergunta | ⚠️ Simulado | Grava no STORE local |
| Responder pergunta | ⚠️ Simulado | Sem notificação real |
| Receber oferta | ⚠️ Simulado | Grava no Supabase (ofertas) mas sem notificação |
| Aceitar/recusar oferta | ⚠️ Simulado | Atualiza oferta no Supabase |
| Receber pagamento | ❌ Ausente | Sem gateway real |
| Despachar (Correios) | ❌ Ausente | Sem contrato/API Correios |
| Receber repasse | ❌ Ausente | Sem gateway real |

### Fluxo: Comprar

| Passo | Estado | Observação |
|---|---|---|
| Cadastrar conta | ✅ Funciona | |
| Buscar produto | ⚠️ Parcial | Produtos reais do Supabase + dados demo do STORE |
| Ver anúncio | ⚠️ Parcial | Dados reais, fotos em base64 |
| Fazer pergunta | ⚠️ Simulado | Grava localmente |
| Fazer oferta | ⚠️ Parcial | Grava no Supabase |
| Iniciar checkout | ⚠️ Simulado | Sem reserva atômica de estoque |
| Pagar (PIX/cartão) | ❌ Ausente | Gateway falso |
| Acompanhar entrega | ⚠️ Simulado | MockCorreiosTrackingService |
| Confirmar recebimento | ⚠️ Simulado | Lógica local |
| Abrir disputa | ⚠️ Simulado | Lógica local |
| Avaliar vendedor | ⚠️ Simulado | Sem validação de compra concluída |

---

## 4. Modelo de dados proposto

### Tabelas existentes (Supabase, já criadas)

| Tabela | Dono | Regra de acesso atual |
|---|---|---|
| `profiles` | Supabase Auth uid | Leitura pública; escrita só pelo próprio usuário |
| `products` | `seller_id` (uuid) | Ativos públicos; rascunhos só do vendedor; escrita só do vendedor |
| `orders` | `buyer_id` (uuid) + `seller_id` (text) | Leitura só das partes; criação só pelo comprador |
| `offers` | `buyer_id` (uuid) + `seller_id` (text) | Leitura só das partes |
| `favorites` | `user_id` (uuid) | Leitura/escrita só do próprio usuário |

### Tabelas a criar

| Tabela | Dono | Acesso |
|---|---|---|
| `questions` | `buyer_id`, `product_id` | Leitura pública; escrita: comprador cria, vendedor responde |
| `order_events` | `order_id` | Leitura das partes; inserção só pelo servidor |
| `disputes` | `order_id`, `opened_by` | Leitura das partes; inserção pelo comprador; resolução pelo admin |
| `reports` | `reporter_id`, `listing_id` | Inserção pelo usuário autenticado; leitura pelo admin |
| `admin_notes` | `order_id`, `admin_id` | Leitura/escrita só por `role=admin` |
| `admin_audit_log` | `admin_id` | Apenas inserção (via trigger/função); leitura pelo admin |
| `settings` | — | Leitura pública; escrita só por `role=admin` |
| `payment_intents` | `order_id`, `buyer_id` | Leitura das partes; criação pelo servidor |
| `webhook_events` | `provider`, `external_id` | Apenas pelo servidor (idempotência) |
| `email_jobs` | `order_id`, `type` | Apenas pelo servidor |
| `emails_enviados` | `type`, `recipient` | Leitura pelo admin e pelo destinatário |
| `shipping_quotes` | `order_id` | Leitura das partes |
| `tracking_events` | `order_id` | Leitura das partes; inserção pelo servidor |
| `payouts` | `order_id`, `seller_id` | Leitura das partes; inserção pelo servidor |
| `ratings` | `order_id`, `rater_id` | Leitura pública; escrita só do comprador após entrega |
| `storage_photos` | `product_id`, `uploader_id` | Leitura pública; escrita só do vendedor |

### Regras de acesso por nível

- **Público**: produtos ativos, perfis de vendedor, perguntas respondidas, notas de vendedor
- **Autenticado**: criar perguntas, favoritos, fazer ofertas
- **Partes do pedido**: detalhes do pedido, rastreio, disputa
- **Admin** (`role=admin` verificado no servidor): todas as tabelas; ações de moderação
- **Servidor** (service key): webhook_events, email_jobs, tracking_events, payouts
