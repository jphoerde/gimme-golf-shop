# Escolha do gateway de pagamento

Comparação para o Gimme Golf Shop — marketplace C2C de golfe, Brasil.
Referências consultadas: documentações oficiais de cada provedor (nov 2026).

---

## Tabela comparativa

| Critério | Mercado Pago | Pagar.me | Asaas |
|---|---|---|---|
| **Split para marketplace** | ✅ Marketplace API com split automático por transação | ✅ Split nativo na criação do pedido | ✅ Cobrança com repasse, mas marketplace menos documentado |
| **Cadastro do vendedor (recebedor)** | Conta Mercado Pago pessoal — pessoa física consegue via app. O Gimme cria o vínculo via API de Sellers. Sem CNPJ exigido do vendedor | Cadastro via API de Recipients; pessoa física aceita com CPF, sem CNPJ | Conta Asaas para o vendedor; pessoa física aceita com CPF |
| **Retenção e liberação programada** | ✅ `release_date` configurável por transação; Gimme define o prazo de custódia no momento da cobrança | ✅ `responsible_seller` + `liable` define quem arca com chargebacks; liberação por regra configurável | ⚠️ Repasse pode ser agendado, mas sem custódia nativa por transação — exige lógica própria |
| **PIX** | ✅ PIX dinâmico com QR code e copia-e-cola | ✅ PIX dinâmico | ✅ PIX dinâmico |
| **Cartão de crédito** | ✅ 1× a 12×, com tokenização via SDK JS (dados de cartão nunca no servidor do Gimme) | ✅ Tokenização via card hash no próprio browser | ✅ Tokenização no browser |
| **Parcelamento** | ✅ Configurável; acréscimo pelo comprador ou pelo Gimme | ✅ Configurável | ✅ Configurável |
| **Estorno** | ✅ Total e parcial via API | ✅ Total e parcial via API | ✅ Total e parcial via API |
| **Custo por transação (cartão)** | 4,98 % (1×); reduz com volume. Taxa de antecipação se quiser receber antes | 2,69 % + R$0,09 (1×, negociável com volume) | 2,99 % (1×) |
| **Custo PIX** | 0,99 % | 0,80 % | 1,00 % |
| **CNPJ exigido do Gimme** | ✅ Sim, para abrir conta Marketplace | ✅ Sim | ✅ Sim |
| **CNPJ exigido do vendedor** | ❌ Não — pessoa física com CPF | ❌ Não — pessoa física com CPF | ❌ Não |
| **Ambiente de teste (sandbox)** | ✅ Sandbox completo com cartões e PIX de teste | ✅ Ambiente de testes separado | ✅ Modo de teste na mesma conta |
| **Webhooks** | ✅ Verificação por chave secreta de assinatura; payload JSON | ✅ Verificação HMAC-SHA256; payload JSON | ✅ Verificação HMAC-SHA256 |
| **Documentação** | ✅ Extensa, em português | ✅ Boa, em português | ⚠️ Mais voltada para cobrança simples; marketplace menos coberto |
| **Link da doc de marketplace** | https://www.mercadopago.com.br/developers/pt/docs/marketplace/introduction | https://docs.pagar.me/docs/marketplace | https://asaasdev.com (menos específico) |

---

## Recomendação

**Mercado Pago.**

Para um marketplace C2C de golfe que começa pequeno, o Mercado Pago é o melhor ponto de partida por três razões práticas:

1. **Reconhecimento do comprador.** O comprador vê o nome Mercado Pago no checkout e reconhece — isso reduz abandono em comparação com um gateway desconhecido.
2. **Vendedor sem CNPJ.** O modelo do Gimme depende de pessoas físicas vendendo equipamento usado. No Mercado Pago, o vendedor cria uma conta pessoal e o Gimme vincula como recebedor via API — sem burocracia de CNPJ para quem está vendendo.
3. **Custódia nativa por transação.** A `release_date` por cobrança é exatamente o que o fluxo de proteção ao comprador precisa: o dinheiro fica retido na própria plataforma regulada até a confirmação de entrega, sem depender de lógica manual do Gimme.

A taxa de cartão (4,98 %) é mais alta que a do Pagar.me, mas o Pagar.me é mais voltado para empresas com volume e negociação contratual, enquanto o Mercado Pago tem self-service.

### O que você precisa fazer para abrir a conta

1. Criar uma conta de **pessoa jurídica** (CNPJ) no Mercado Pago em mercadopago.com.br/hub/registration/landing.
2. Solicitar acesso à **API de Marketplace** pelo portal de desenvolvedores — há uma etapa de aprovação que pode levar alguns dias.
3. Receber o `client_id` e o `client_secret` do aplicativo criado no dashboard de desenvolvedores.
4. Configurar o webhook: na dashboard, apontar para `https://gimmegolf.com.br/api/webhooks/mercadopago`.
5. Configurar as variáveis de ambiente (ver `.env.example`).
