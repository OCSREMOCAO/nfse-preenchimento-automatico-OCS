# NFS-e OCS | Emissão Rápida

![Versão](https://img.shields.io/badge/versão-3.5.38-233c70) ![Plataforma](https://img.shields.io/badge/plataforma-Tampermonkey-333333) ![Idioma](https://img.shields.io/badge/idioma-PT--BR-16834a)

Automação de preenchimento assistido de notas fiscais de serviço no Portal Nacional da NFS-e, desenvolvida para a operação da OCS Remoção de Entulhos.

[![Instalar script](https://img.shields.io/badge/INSTALAR%20SCRIPT-Tampermonkey-233c70?style=for-the-badge)](https://raw.githubusercontent.com/OCSREMOCAO/nfse-preenchimento-automatico-OCS/main/nfse-automatico.OCS.user.js)

## Funcionalidades

- Importação de faturas e comprovantes de pedidos em PDF, com botões independentes.
- Consulta de CPF/CNPJ e preenchimento assistido do endereço, priorizando o cadastro localizado pelo portal.
- Agrupamento de serviços e conferência de quantidades e valores.
- Preenchimento tributário para Diadema, São Bernardo do Campo e São Paulo.
- Confirmação de retenção de ISS e alíquotas pelo operador.
- Painel compacto, barra de progresso e estados de janela persistentes.
- Avanço até a revisão final, sem emissão definitiva automática.

- Emissão em lote com tributação individual ou compartilhada.

## Melhorias da versão 3.5.38

- Correção do reconhecimento de caçambas com descrição dividida em várias linhas e agrupamento por endereço e valor unitário.

## Melhorias da versão 3.5.36

- Normalização de números de imóveis para agrupamento de serviços.
- Descrição genérica de serviços não reconhecidos, com quantidade, endereço e valor unitário.
- Exclusão de itens zerados e tratamento de linhas de desconto.
- Compatibilidade com cabeçalhos de pedido com dois-pontos.
- Inicialização do portal antes da consulta do tomador.

## Instalação

1. Instale a extensão [Tampermonkey](https://www.tampermonkey.net/) no navegador.
2. Clique no botão **Instalar script** acima e confirme a instalação.
3. Acesse o [Portal Nacional da NFS-e](https://www.nfse.gov.br/EmissorNacional/) e abra a emissão completa.
4. Caso já utilize o script, atualize a instalação existente em vez de criar uma cópia duplicada.

## Utilização

1. Importe a fatura ou o pedido correspondente, ou preencha o painel manualmente.
2. Confira a retenção de ISS e as alíquotas aplicáveis.
3. Inicie o preenchimento e acompanhe o progresso.
4. Confira os dados na revisão final antes de emitir a nota manualmente.

Para reativar o painel após fechá-lo, utilize **Alt + Shift + O**.

## Atualizações automáticas

O script contém os metadados `@updateURL` e `@downloadURL`, apontando para o arquivo oficial deste repositório. O Tampermonkey verifica novas versões conforme as configurações da extensão. Mantenha a verificação de atualizações habilitada; também é possível solicitar uma verificação manual pelo painel da extensão.

Para publicar uma atualização, mantenha o nome e namespace do script, incremente `@version` e substitua o arquivo `nfse-automatico.OCS.user.js` na branch `main`. Não é necessário reinstalar a cada publicação quando as atualizações estiverem habilitadas.

## Segurança e limitações

A leitura de PDF ocorre no navegador com PDF.js, carregado como dependência externa pelo Tampermonkey. Não publique faturas, pedidos ou dados de clientes neste repositório. O operador deve conferir endereço, classificação tributária, valores e alíquotas. Documentos com formatos não reconhecidos ou divergências podem exigir intervenção manual. O script não contorna CAPTCHA.

## Histórico

Consulte o [CHANGELOG](CHANGELOG.md).

**Autor:** Tarcísio Silveira · OCS Remoção de Entulhos

Projeto independente, sem vínculo oficial com o Portal Nacional da NFS-e.

## Emissão em lote

1. Clique em **Emissão em lote** e selecione os PDFs das faturas.
2. Escolha a tributação individual ou a mesma tributação para todas. Em ambos os modos, confirme a retenção e as alíquotas no painel inicial.
3. No modo individual, as próximas notas exigem confirmação própria. No modo compartilhado, os tributos confirmados são reutilizados no lote atual, respeitando as exceções de serviços personalizados e mudança de mês.
4. Confira e emita manualmente cada nota, baixe o PDF e clique em **Nova NFS-e** para avançar.

A fila fica no armazenamento local do navegador. Evite múltiplas abas simultâneas. Caso a fila pare, confira a emissão no portal antes de usar a recuperação manual. A emissão definitiva nunca é automática.


## Consolidação de faturas — v3.5.38

Consolidação de múltiplas faturas PDF do mesmo CNPJ em uma única NFS-e, com agrupamento de serviços por endereço e valor unitário, validação de duplicidades e confirmação única da tributação.
