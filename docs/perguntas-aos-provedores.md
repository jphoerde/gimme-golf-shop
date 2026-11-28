# Perguntas para os provedores

Registre aqui dúvidas encontradas na documentação. Use para enviar ao suporte antes de integrar.

---

## Mercado Pago

**Enviar para:** developers@mercadopago.com / chat no dashboard de desenvolvedores

1. Para um marketplace C2C onde o vendedor é pessoa física sem CNPJ: o cadastro do recebedor (Sellers API) aceita apenas CPF? Há algum limite de valor de repasse por mês para pessoa física?

2. A `release_date` na cobrança é por transação ou é uma configuração global da conta? Posso definir 48h de custódia por pedido individualmente?

3. No ambiente de sandbox, o webhook de pagamento confirmado dispara automaticamente após a confirmação simulada, ou preciso simular manualmente via API?

4. Qual é o prazo máximo de retenção do repasse (campo `release_date`)? Existe um máximo definido nos termos?

5. Para estorno após liberação do repasse ao vendedor: o valor volta de onde? Do saldo do vendedor ou da conta do marketplace?

---

## Correios

**Enviar para:** suporte no portal Meu Correios / atendimento empresarial

1. Pessoa jurídica de pequeno porte (MEI ou ME) consegue assinar o contrato de encomendas para emitir etiquetas via API? Qual é o volume mínimo mensal exigido?

2. No contrato de marketplace (Gimme emite etiquetas em nome dos vendedores), cada envio precisa ter o CNPJ/CPF do vendedor como remetente, ou pode ser sempre o CNPJ do Gimme?

3. O ambiente de homologação (`apidng.correios.com.br`) exige cartão de postagem real, ou há credenciais de teste que posso usar antes de assinar o contrato?

4. Qual é o limite de requisições por minuto/hora na API de rastreio? Há um intervalo mínimo entre consultas do mesmo código?

5. O evento "ENTREGUE" na API de rastreio é definitivo ou pode ser revertido (ex: tentativa de entrega registrada como entregue por engano)?

---

## Resend

**Enviar para:** support@resend.com

1. O free tier (3.000 e-mails/mês) permite domínios customizados, ou é só para o domínio padrão deles?

2. Há webhooks de bounce e reclamação de spam? Como configurar para remover automaticamente destinatários que reclamaram?

3. O subdomínio `avisos.gimmegolf.com.br` precisa ter um registro MX real, ou o MX de retorno é só para processamento dos bounces pelo Resend?
