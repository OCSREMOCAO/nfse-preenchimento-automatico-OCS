// ==UserScript==
 // @name         NFS-e - Preenchimento Automático OCS
 // @namespace    nfse-automacao-local
 // @version      3.5.38
 // @author       Tarcísio Silveira
 // @description  Painel flutuante de emissão assistida, preenchimento sequencial e revisão obrigatória; mantém automações OCS
 // @match        https://www.nfse.gov.br/EmissorNacional/*
 // @match        https://nfse.gov.br/EmissorNacional/*
 // @run-at       document-idle
 // @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
 // @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
 // @homepageURL  https://github.com/OCSREMOCAO/nfse-preenchimento-automatico-OCS
 // @supportURL   https://github.com/OCSREMOCAO/nfse-preenchimento-automatico-OCS/issues
 // @updateURL    https://raw.githubusercontent.com/OCSREMOCAO/nfse-preenchimento-automatico-OCS/main/nfse-automatico.OCS.user.js
 // @downloadURL  https://raw.githubusercontent.com/OCSREMOCAO/nfse-preenchimento-automatico-OCS/main/nfse-automatico.OCS.user.js
 // @grant        none
 // ==/UserScript==


(function () {
  'use strict';
  const CHAVE_MODO_OCS = 'ocs_nfse_modo_3515';
  const lerModoOCS = () => localStorage.getItem(CHAVE_MODO_OCS) || 'full';
  // Reativação explícita, inclusive quando todas as rotinas estão suspensas.
  document.addEventListener('keydown', e => {
    if (e.altKey && e.shiftKey && e.code === 'KeyO' && !e.repeat && lerModoOCS() === 'closed') {
      e.preventDefault(); localStorage.setItem(CHAVE_MODO_OCS, 'full'); location.reload();
    }
  });
  if (lerModoOCS() === 'closed') return;


  const REGIME =
    'Regime de apuração dos tributos federais e municipal pelo Simples Nacional';

  const CODIGO = '07.09.01';
  const NBS = '124033200';
  const NBS_EXIBICAO = '1.2403.32.00';

  const MUNICIPIOS = [
    { nome: 'Diadema', busca: 'Diadema/SP', complementar: '07.09.01.001' },
    { nome: 'SBC', busca: 'São Bernardo do Campo/SP', complementar: '07.09.01.001' },
    { nome: 'São Paulo', busca: 'São Paulo/SP', complementar: '07.09.01.099' }
  ];

  const ID_PAINEL_MUNICIPIOS = 'nfse-municipios';
  const ID_PAINEL_SUCESSO = 'nfse-painel-sucesso-topo';

  const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

  function normalizar(texto) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function atualizarInput(campo, valor) {
    if (!campo) return;

    if (campo.value === valor) return; // Não dispara nova consulta para a mesma competência.

    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )?.set;

    if (setter) {
      setter.call(campo, valor);
    } else {
      campo.value = valor;
    }

    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    campo.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function textoVisivel(el) {
    return [
      el?.textContent,
      el?.value,
      el?.title,
      el?.getAttribute?.('aria-label'),
      el?.getAttribute?.('data-original-title'),
      el?.getAttribute?.('href')
    ]
      .filter(Boolean)
      .join(' ');
  }

  // =====================================
  // ETAPA 1 - PESSOAS
  // =====================================

  function marcarIBSCBS() {
    const radios = [...document.querySelectorAll('input[type="radio"]')];

    const radioNao = radios.find(radio => {
      const labels = radio.labels ? [...radio.labels].map(l => l.textContent) : [];
      const contexto = labels.join(' ');
      return normalizar(contexto) === 'nao' || normalizar(contexto).endsWith(' nao');
    });

    if (radioNao && !radioNao.checked) {
      radioNao.click();
    }
  }

  function preencherCompetencia() {
    const campo = [...document.querySelectorAll('input')].find(input => {
      const identificacao = [
        input.id,
        input.name,
        input.placeholder,
        input.getAttribute('aria-label'),
        ...(input.labels ? [...input.labels].map(l => l.textContent) : [])
      ].join(' ');

      return normalizar(identificacao).includes('competencia');
    });

    if (!campo || campo.disabled || campo.readOnly) return;

    const hoje = new Date();

    const valor = campo.type === 'date'
      ? [
          hoje.getFullYear(),
          String(hoje.getMonth() + 1).padStart(2, '0'),
          String(hoje.getDate()).padStart(2, '0')
        ].join('-')
      : [
          String(hoje.getDate()).padStart(2, '0'),
          String(hoje.getMonth() + 1).padStart(2, '0'),
          hoje.getFullYear()
        ].join('/');

    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )?.set;

    if (setter) {
      setter.call(campo, valor);
    } else {
      campo.value = valor;
    }

    ['input', 'change', 'blur'].forEach(evento => {
      campo.dispatchEvent(new Event(evento, { bubbles: true }));
    });
  }

  function selecionarRegime() {
    const alvo = normalizar(REGIME);

    const containers = [...document.querySelectorAll('.chosen-container-single')];

    for (const container of containers) {
      const select = container.previousElementSibling;

      if (!select || select.tagName !== 'SELECT') continue;

      const opcao = [...select.options].find(
        item => normalizar(item.textContent) === alvo
      );

      if (!opcao) continue;

      if (select.value === opcao.value) return;
      select.value = opcao.value;
      if (window.jQuery) {
        window.jQuery(select).trigger('chosen:updated').trigger('change');
      } else {
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }

      console.log('[NFS-e] Regime selecionado.');
      return;
    }
  }

  // =====================================
  // SELECT2 - FUNÇÕES COMPARTILHADAS
  // =====================================

  function obterSelecionado(select) {
    if (!select) return '';

    if (window.jQuery && window.jQuery(select).data('select2')) {
      const dados = window.jQuery(select).select2('data');
      if (dados?.length) return dados[0].text || '';
    }

    return select.selectedOptions?.[0]?.textContent || '';
  }

  function localizarMunicipio() {
    const rotulos = [...document.querySelectorAll('label')];

    const rotulo = rotulos.find(el =>
      normalizar(el.textContent).replace(/\*/g, '').trim() === 'municipio'
    );

    if (rotulo) {
      if (rotulo.htmlFor) {
        const campo = document.getElementById(rotulo.htmlFor);
        if (campo?.tagName === 'SELECT') return campo;
      }

      const grupo = rotulo.closest('.form-group, [class*="col-"]') || rotulo.parentElement;
      const select = grupo?.querySelector('select');
      if (select) return select;
    }

    return [...document.querySelectorAll('select')].find(select =>
      normalizar(select.id + ' ' + select.name).includes('municipio')
    ) || null;
  }

  // =====================================
  // ETAPA 2 - MUNICÍPIOS
  // =====================================

  // Controle único: impede que duas cidades disputem os campos dependentes.
  let selecaoMunicipalEmAndamento = false;

  function municipioConfirmado(municipio) {
    const campo = localizarMunicipio();
    return !!campo && normalizar(obterSelecionado(campo)) === normalizar(municipio.busca);
  }

  async function selecionarMunicipio(municipio) {
    const select = localizarMunicipio();
    if (!select) return false;
    if (municipioConfirmado(municipio)) return true;

    const alvo = normalizar(municipio.busca);
    for (let rodada = 0; rodada < 3; rodada++) {
      if (window.jQuery && window.jQuery(select).data('select2')) {
        window.jQuery(select).select2('open');
      } else {
        select.parentElement?.querySelector('.select2-selection')?.click();
      }

      let pesquisa = null;
      for (let i = 0; i < 15; i++) {
        pesquisa = document.querySelector('.select2-container--open .select2-search__field');
        if (pesquisa) break;
        await esperar(150);
      }
      if (!pesquisa) continue;
      atualizarInput(pesquisa, municipio.busca.split('/')[0]);
      if (window.jQuery) window.jQuery(pesquisa).trigger('keyup');

      for (let i = 0; i < 35; i++) {
        if (municipioConfirmado(municipio)) return true;
        const opcoes = [...document.querySelectorAll(
          '.select2-container--open .select2-results__option--selectable'
        )];
        const opcao = opcoes.find(item => normalizar(item.textContent) === alvo);
        if (opcao) {
          opcao.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
          await esperar(300);
          if (municipioConfirmado(municipio)) return true;
          if (opcao.isConnected) opcao.click();
          await esperar(350);
          if (municipioConfirmado(municipio)) return true;
          break;
        }
        await esperar(200);
      }
    }
    return municipioConfirmado(municipio);
  }

  async function esperarCodigoNacional(municipio, limiteMs = 14000) {
    const inicio = Date.now();
    while (Date.now() - inicio < limiteMs) {
      if (!municipioConfirmado(municipio)) return false;
      if (identificarCodigo(textoTributacao(localizarTributacao()))) return true;
      await esperar(250);
    }
    return false;
  }

  async function preencherServicoMunicipio(municipio, informar) {
    const aviso = mensagem => {
      console.log('[NFS-e] ' + mensagem);
      if (typeof informar === 'function') informar(mensagem);
    };
    if (!municipioConfirmado(municipio)) return false;

    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      if (!municipioConfirmado(municipio)) return false;
      aviso('Aguardando tributação nacional (tentativa ' + tentativa + '/3)...');
      // Aguarda a carga das opções antes de tentar selecionar.
      const local = localizarTributacao();
      if (!identificarCodigo(textoTributacao(local))) {
        await preencherTributacao(false);
      }
      const nacionalOK = await esperarCodigoNacional(municipio, 12000);
      if (!nacionalOK) {
        await esperar(600);
        continue;
      }

      aviso('Código nacional confirmado. Aguardando complementar...');
      const complementarOK = await preencherComplementarMunicipal(municipio);
      if (complementarOK && municipioConfirmado(municipio)) {
        aviso('Município, código nacional e complementar confirmados.');
        await preencherNBS();
        marcarNaoISSQN(true);
        return true;
      }
      // O portal pode substituir o select Chosen após a resposta assíncrona.
      // Uma nova tentativa consulta os elementos atuais, sem reutilizar referências antigas.
      aviso('Complementar ainda não confirmado; nova tentativa automática...');
      await esperar(1000);
    }
    await preencherNBS();
    marcarNaoISSQN(true);
    aviso('Não foi possível confirmar o complementar. Confira antes de avançar.');
    return false;
  }

  function criarBotoesMunicipios() {
    if (document.getElementById(ID_PAINEL_MUNICIPIOS)) return;

    const painel = document.createElement('div');
    painel.id = ID_PAINEL_MUNICIPIOS;
    painel.style.cssText = `
      margin: 12px 0;
      padding: 14px;
      background: #f4f6fa;
      border: 1px solid #d7dce5;
      border-radius: 8px;
      font-family: Arial, sans-serif;
    `;

    const titulo = document.createElement('div');
    titulo.textContent = 'SELEÇÃO RÁPIDA DE MUNICÍPIO';
    titulo.style.cssText = `
      font-size: 12px;
      font-weight: bold;
      color: #40549a;
      margin-bottom: 10px;
    `;
    painel.appendChild(titulo);

    const grupo = document.createElement('div');
    grupo.style.cssText = `
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    `;

    const status = document.createElement('div');
    status.style.cssText = `
      font-size: 12px;
      margin-top: 10px;
      color: #475569;
    `;

    MUNICIPIOS.forEach(municipio => {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.textContent = municipio.nome;
      botao.style.cssText = `
        padding: 10px 18px;
        background: white;
        border: 1px solid #cbd5e1;
        border-radius: 6px;
        cursor: pointer;
        font-weight: bold;
        color: #334155;
      `;

      botao.addEventListener('click', async () => {
        if (selecaoMunicipalEmAndamento) return;
        selecaoMunicipalEmAndamento = true;
        const botoes = [...grupo.querySelectorAll('button')];
        botoes.forEach(b => { b.disabled = true; b.style.opacity = '0.65'; });
        status.textContent = 'Selecionando ' + municipio.busca + '...';
        try {
          const sucesso = await selecionarMunicipio(municipio);
          if (!sucesso) {
            status.textContent = 'Não foi possível confirmar o município. Tente novamente.';
            return;
          }
          botoes.forEach(b => { b.style.background = 'white'; b.style.color = '#334155'; });
          botao.style.background = '#40549a';
          botao.style.color = 'white';
          await preencherServicoMunicipio(municipio, mensagem => { status.textContent = mensagem; });
        } catch (erro) {
          console.error('[NFS-e] Erro na seleção municipal:', erro);
          status.textContent = 'Erro ao preencher. Confira os campos e tente novamente.';
        } finally {
          selecaoMunicipalEmAndamento = false;
          botoes.forEach(b => { b.disabled = false; b.style.opacity = '1'; });
        }
      });

      grupo.appendChild(botao);
    });

    painel.appendChild(grupo);
    painel.appendChild(status);

    const select = localizarMunicipio();

    if (select) {
      const grupoCampo = select.closest('.form-group, [class*="col-"]');
      if (grupoCampo) {
        grupoCampo.insertAdjacentElement('afterend', painel);
      } else {
        select.parentElement?.appendChild(painel);
      }
    } else {
      document.body.appendChild(painel);

    }
  }

  // =====================================
  // TRIBUTAÇÃO AUTOMÁTICA
  // =====================================

  let tributacaoEmAndamento = false;

  const identificarCodigo = texto =>
    normalizar(texto).startsWith(normalizar(CODIGO)) &&
    !/[0-9]/.test(normalizar(texto).charAt(CODIGO.length));

  function localizarTributacao() {
    let select = document.querySelector(
      'select[id*="CodigoTributacaoNacional"], select[name*="CodigoTributacaoNacional"]'
    );

    const visual = [...document.querySelectorAll(
      '[id*="CodigoTributacaoNacional"][id$="-container"]'
    )].find(el => el.closest('.select2-selection'));

    const container = visual?.closest('.select2-container');

    if (!select && container) {
      const anterior = container.previousElementSibling;
      if (anterior?.tagName === 'SELECT') select = anterior;
    }

    let gatilho = container?.querySelector('.select2-selection');

    if (!gatilho && select) {
      gatilho = document.getElementById('select2-' + select.id + '-container')
        ?.closest('.select2-selection');
    }

    if (!gatilho && select) {
      gatilho = select.parentElement?.querySelector('.select2-selection');
    }

    return { select, gatilho };
  }

  function textoTributacao(local) {
    const textos = [];

    if (local.select) textos.push(obterSelecionado(local.select));

    if (local.gatilho) {
      const exibido = local.gatilho.querySelector('.select2-selection__rendered');
      if (exibido) textos.push(exibido.textContent);
    }

    return textos.filter(Boolean).join(' | ');
  }

  function alterarStatusCodigo(mensagem) {
    console.log('[NFS-e] ' + mensagem);
  }

  async function abrirTributacao(local) {
    const $ = window.jQuery;

    if (local.select && $ && $(local.select).data('select2')) {
      $(local.select).select2('open');
    } else {
      local.gatilho?.click();
    }

    for (let i = 0; i < 15; i++) {
      const pesquisa = document.querySelector(
        '.select2-container--open .select2-search__field'
      );
      if (pesquisa) return pesquisa;
      await esperar(150);
    }

    return null;
  }

  async function procurarCodigo(local, termo) {
    const pesquisa = await abrirTributacao(local);
    if (!pesquisa) {
      alterarStatusCodigo('Campo de pesquisa da tributação não encontrado.');
      return false;
    }

    pesquisa.focus();
    atualizarInput(pesquisa, termo);

    if (window.jQuery) {
      window.jQuery(pesquisa).trigger('keyup');
    }

    for (let tentativa = 0; tentativa < 25; tentativa++) {
      await esperar(200);

      const resultados = [...document.querySelectorAll(
        '.select2-container--open .select2-results__option--selectable'
      )];

      const correspondentes = resultados.filter(item =>
        identificarCodigo(item.textContent) &&
        item.getClientRects().length > 0
      );

      if (correspondentes.length > 1) {
        alterarStatusCodigo('Mais de uma opção de tributação encontrada.');
        return false;
      }

      const opcao = correspondentes[0];
      if (!opcao) continue;

      opcao.dispatchEvent(new MouseEvent('mouseup', {
        bubbles: true,
        cancelable: true,
        view: window
      }));

      await esperar(300);

      if (identificarCodigo(textoTributacao(local))) return true;

      if (opcao.isConnected) {
        opcao.click();
        await esperar(300);
      }

      if (identificarCodigo(textoTributacao(local))) return true;
    }

    return false;
  }

  async function preencherTributacao(manual = false) {
    if (tributacaoEmAndamento) {
      for (let i = 0; i < 60 && tributacaoEmAndamento; i++) await esperar(200);
      return identificarCodigo(textoTributacao(localizarTributacao()));
    }
    tributacaoEmAndamento = true;
    try {
      for (let rodada = 0; rodada < 3; rodada++) {
        const local = localizarTributacao();
        if (!local.select && !local.gatilho) {
          await esperar(400);
          continue;
        }
        const atual = textoTributacao(local);
        if (identificarCodigo(atual)) return true;
        if (!manual && atual && !/selecione|^\s*$/i.test(atual)) {
          alterarStatusCodigo('Outro código nacional selecionado; preservado.');
          return false;
        }
        if (local.select && !local.select.disabled) {
          const opcoes = [...local.select.options].filter(item =>
            item.value && identificarCodigo(item.textContent)
          );
          if (opcoes.length === 1) {
            local.select.value = opcoes[0].value;
            if (window.jQuery) {
              window.jQuery(local.select).trigger('change');
            } else {
              local.select.dispatchEvent(new Event('change', { bubbles: true }));
            }
            for (let i = 0; i < 16; i++) {
              if (identificarCodigo(textoTributacao(localizarTributacao()))) return true;
              await esperar(200);
            }
          }
        }
        if (await procurarCodigo(local, 'varri')) return true;
        if (await procurarCodigo(local, CODIGO)) return true;
        await esperar(650);
      }
      alterarStatusCodigo('Código nacional não confirmado.');
      return false;
    } catch (erro) {
      console.error('[NFS-e] Erro na tributação:', erro);
      return false;
    } finally {
      tributacaoEmAndamento = false;
    }
  }

  // =====================================
  // CÓDIGO COMPLEMENTAR MUNICIPAL
  // =====================================

  function correspondeComplementar(texto, codigo) {
    const valor = normalizar(texto);
    const alvo = normalizar(codigo);

    return valor === alvo ||
      (valor.startsWith(alvo) && !/[0-9.]/.test(valor.charAt(alvo.length)));
  }

  async function preencherComplementarMunicipal(municipio) {
    const id = 'ServicoPrestado_CodigoComplementarMunicipal';
    const idChosen = id + '_chosen';
    const codigo = municipio.complementar;

    function cidadeConfere() {
      const selectCidade = localizarMunicipio();
      return !!selectCidade &&
        normalizar(obterSelecionado(selectCidade)) === normalizar(municipio.busca);
    }

    function selecionadoConfere(select, chosen) {
      const opcao = select?.selectedOptions?.[0];
      const textoOriginal = opcao?.textContent || '';
      const textoVisual = chosen?.querySelector('.chosen-single span')?.textContent || '';

      return !!select?.value &&
        correspondeComplementar(textoOriginal, codigo) &&
        correspondeComplementar(textoVisual, codigo);
    }

    if (!cidadeConfere()) return false;

    if (!identificarCodigo(textoTributacao(localizarTributacao()))) {
      console.warn('[NFS-e] Código nacional ainda não confirmado.');
      return false;
    }

    for (let tentativa = 0; tentativa < 36; tentativa++) {
      if (!cidadeConfere()) return false;

      const select = document.getElementById(id);
      const chosen = document.getElementById(idChosen);

      if (select?.tagName === 'SELECT' && chosen) {
        const opcoes = [...select.options].filter(opcao =>
          opcao.value &&
          correspondeComplementar(opcao.textContent, codigo)
        );

        if (opcoes.length === 1) {
          if (selecionadoConfere(select, chosen)) return true;

          select.value = opcoes[0].value;
          if (window.jQuery) {
            window.jQuery(select).trigger('change').trigger('chosen:updated');
          } else {
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }

          await esperar(250);

          if (selecionadoConfere(select, chosen)) {
            console.log('[NFS-e] Complementar confirmado:', codigo);
            return true;
          }

          chosen.querySelector('.chosen-single')?.click();
          await esperar(150);

          const resultado = [...chosen.querySelectorAll('.chosen-results li.active-result')].find(li =>
            correspondeComplementar(li.textContent, codigo)
          );

          if (resultado) {
            resultado.dispatchEvent(new MouseEvent('mouseup', {
              bubbles: true,
              cancelable: true,
              view: window
            }));
            await esperar(250);
          }

          if (selecionadoConfere(select, chosen)) {
            console.log('[NFS-e] Complementar confirmado:', codigo);
            return true;
          }
        }
      }

      await esperar(250);
    }

    console.warn('[NFS-e] Complementar não confirmado:', municipio.busca, codigo);
    return false;
  }

  // =====================================
  // ISSQN = NÃO
  // =====================================

  function localizarGrupoISSQN() {
    const frase = 'o servico/fornecimento prestado e um caso de';

    const possiveis = [...document.querySelectorAll('label, legend, p, span, div, strong')]
      .filter(el => {
        const texto = normalizar(el.textContent);
        return texto.includes(frase) && texto.includes('issqn');
      })
      .sort((a, b) => a.textContent.length - b.textContent.length);

    for (const pergunta of possiveis) {
      let bloco = pergunta;

      for (let nivel = 0; nivel < 9 && bloco; nivel++, bloco = bloco.parentElement) {
        const radios = [...bloco.querySelectorAll('input[type="radio"]')];
        if (radios.length < 2 || radios.length > 4) continue;

        function rotulo(radio) {
          const labels = radio.labels ? [...radio.labels] : [];
          const nomes = labels.map(el => el.textContent).join(' ').trim();

          return normalizar(
            nomes ||
            radio.closest('label')?.textContent ||
            radio.parentElement?.textContent ||
            ''
          );
        }

        const nao = radios.find(r => rotulo(r) === 'nao');
        const sim = radios.find(r => rotulo(r) === 'sim');

        if (nao && sim && (!nao.name || !sim.name || nao.name === sim.name)) {
          return { nao, sim };
        }
      }
    }

    return null;
  }

  function marcarNaoISSQN(forcar = false) {
    const grupo = localizarGrupoISSQN();

    if (!grupo) {
      console.warn('[NFS-e] Opções Não/Sim do ISSQN não localizadas.');
      return false;
    }

    if (!forcar && grupo.sim.checked) return false;
    if (grupo.nao.checked) return true;

    grupo.nao.click();

    if (grupo.nao.checked) {
      console.log('[NFS-e] ISSQN: opção Não marcada.');
      return true;
    }

    return false;
  }

  function observarISSQN() {
    let agendado = null;

    const observer = new MutationObserver(() => {
      if (agendado !== null) clearTimeout(agendado);

      agendado = setTimeout(() => {
        agendado = null;
        const grupo = localizarGrupoISSQN();

        if (grupo && !grupo.nao.checked && !grupo.sim.checked) {
          marcarNaoISSQN(false);
        }
      }, 200);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  // =====================================
  // ITEM NBS
  // =====================================

  let nbsEmAndamento = false;

  function correspondeNBS(texto) {
    const valor = String(texto || '').trim();
    const prefixo = valor.match(/^(?:NBS\s*[:\-]\s*)?([0-9.]+)/i);
    if (!prefixo) return false;
    return prefixo[1].replace(/\D/g, '') === NBS;
  }

  function localizarNBS() {
    let select = [...document.querySelectorAll('select')].find(el =>
      /nbs/i.test(el.id + ' ' + el.name)
    ) || null;

    const label = [...document.querySelectorAll('label')].find(el =>
      normalizar(el.textContent).includes('item da nbs correspondente')
    );

    if (!select && label?.htmlFor) {
      const vinculado = document.getElementById(label.htmlFor);
      if (vinculado?.tagName === 'SELECT') select = vinculado;
    }

    if (!select && label) {
      const bloco = label.closest('.form-group, [class*="col-"]') || label.parentElement;
      select = bloco?.querySelector('select') || null;
    }

    if (!select) return null;

    const chosen = document.getElementById(select.id + '_chosen') ||
      (select.nextElementSibling?.classList.contains('chosen-container')
        ? select.nextElementSibling
        : null);

    const select2 = document.getElementById('select2-' + select.id + '-container')
      ?.closest('.select2-container') ||
      (select.nextElementSibling?.classList.contains('select2-container')
        ? select.nextElementSibling
        : null);

    return { select, chosen, select2 };
  }

  function NBSConfirmado(campo) {
    if (!campo?.select?.value) return false;

    const opcao = campo.select.selectedOptions?.[0];
    if (!opcao) return false;

    if (!correspondeNBS(opcao.textContent) && !correspondeNBS(opcao.value)) {
      return false;
    }

    if (campo.chosen) {
      const exibido = campo.chosen.querySelector('.chosen-single span')?.textContent || '';
      return normalizar(exibido) === normalizar(opcao.textContent);
    }

    if (campo.select2) {
      const exibido = campo.select2.querySelector('.select2-selection__rendered')?.textContent || '';
      return normalizar(exibido) === normalizar(opcao.textContent);
    }

    return true;
  }

  async function preencherNBS() {
    if (nbsEmAndamento) return false;
    nbsEmAndamento = true;

    try {
      let campo = null;

      for (let tentativa = 0; tentativa < 40; tentativa++) {
        campo = localizarNBS();
        if (campo?.select && !campo.select.disabled) break;
        await esperar(250);
      }

      if (!campo?.select || campo.select.disabled) {
        console.warn('[NFS-e] Campo NBS ainda não disponível.');
        return false;
      }

      if (NBSConfirmado(campo)) return true;

      const selecionado = campo.select.selectedOptions?.[0];

      if (
        campo.select.value &&
        selecionado &&
        !/selecione|escolha/i.test(selecionado.textContent) &&
        !correspondeNBS(selecionado.textContent) &&
        !correspondeNBS(selecionado.value)
      ) {
        console.warn('[NFS-e] Outro NBS já selecionado.');
        return false;
      }

      for (let tentativa = 0; tentativa < 24; tentativa++) {
        const opcoes = [...campo.select.options].filter(opt =>
          opt.value &&
          (correspondeNBS(opt.textContent) || correspondeNBS(opt.value))
        );

        if (opcoes.length === 1) {
          campo.select.value = opcoes[0].value;
          campo.select.dispatchEvent(new Event('change', { bubbles: true }));

          if (window.jQuery) {
            const $ = window.jQuery;
            if (campo.chosen) $(campo.select).trigger('chosen:updated');
            $(campo.select).trigger('change');
          }

          await esperar(250);

          if (NBSConfirmado(campo)) {
            console.log('[NFS-e] NBS preenchido:', NBS_EXIBICAO);
            return true;
          }
        }

        if (opcoes.length > 1) return false;
        await esperar(250);
      }

      if (campo.chosen) {
        campo.chosen.querySelector('.chosen-single')?.click();
        await esperar(200);

        const busca = campo.chosen.querySelector('.chosen-search input');

        if (busca) {
          busca.focus();
          atualizarInput(busca, NBS);
          if (window.jQuery) window.jQuery(busca).trigger('keyup');
        }

        for (let i = 0; i < 20; i++) {
          const opcoes = [...campo.chosen.querySelectorAll('.chosen-results li.active-result')]
            .filter(el => correspondeNBS(el.textContent));

          if (opcoes.length === 1) {
            opcoes[0].dispatchEvent(new MouseEvent('mouseup', {
              bubbles: true,
              cancelable: true,
              view: window
            }));

            await esperar(250);

            if (NBSConfirmado(campo)) return true;

            if (opcoes[0].isConnected) opcoes[0].click();

            await esperar(250);
            return NBSConfirmado(campo);
          }

          if (opcoes.length > 1) return false;
          await esperar(200);
        }
      } else if (campo.select2) {
        const $ = window.jQuery;

        if ($ && $(campo.select).data('select2')) {
          $(campo.select).select2('open');
        } else {
          campo.select2.querySelector('.select2-selection')?.click();
        }

        await esperar(250);

        const busca = document.querySelector('.select2-container--open .select2-search__field');

        if (busca) {
          busca.focus();
          atualizarInput(busca, NBS);
          if ($) $(busca).trigger('keyup');
        }

        for (let i = 0; i < 25; i++) {
          const opcoes = [...document.querySelectorAll(
            '.select2-container--open .select2-results__option--selectable'
          )].filter(el => correspondeNBS(el.textContent));

          if (opcoes.length === 1) {
            opcoes[0].dispatchEvent(new MouseEvent('mouseup', {
              bubbles: true,
              cancelable: true,
              view: window
            }));

            await esperar(250);

            if (NBSConfirmado(campo)) return true;

            if (opcoes[0].isConnected) opcoes[0].click();

            await esperar(250);
            return NBSConfirmado(campo);
          }

          if (opcoes.length > 1) return false;
          await esperar(200);
        }
      }

      console.warn('[NFS-e] NBS não confirmado:', NBS_EXIBICAO);
      return false;
    } catch (erro) {
      console.error('[NFS-e] Erro no campo NBS:', erro);
      return false;
    } finally {
      nbsEmAndamento = false;
    }
  }

  // =====================================
  // VALORES - PIS/COFINS = 00 - NENHUM
  // =====================================

  function opcaoNenhumPISCOFINS(opcao) {
    const nome = normalizar(opcao?.textContent);
    return /^00\s*[-–—:]\s*nenhum\b/.test(nome) ||
      (nome === 'nenhum' && /^(00|0)$/.test(opcao?.value || ''));
  }

  function localizarSituacaoPISCOFINS() {
    const labels = [...document.querySelectorAll('label')];

    const rotulo = labels.find(el =>
      normalizar(el.textContent).includes('situacao tributaria do pis/cofins')
    );

    if (rotulo?.htmlFor) {
      const vinculado = document.getElementById(rotulo.htmlFor);
      if (vinculado?.tagName === 'SELECT') return vinculado;
    }

    if (rotulo) {
      let bloco = rotulo.parentElement;
      for (let nivel = 0; nivel < 4 && bloco; nivel++) {
        const selects = [...bloco.querySelectorAll('select')];
        if (selects.length === 1) return selects[0];
        bloco = bloco.parentElement;
      }
    }

    return [...document.querySelectorAll('select')].find(s => {
      const identificador = normalizar(s.id + ' ' + s.name).replace(/[^a-z0-9]/g, '');
      return identificador.includes('situacaotributaria') &&
        (identificador.includes('pis') || identificador.includes('cofins'));
    }) || null;
  }

  function situacaoPISCOFINSConfirmada(select, opcao) {
    if (
      !select ||
      !opcao ||
      select.value !== opcao.value ||
      !opcaoNenhumPISCOFINS(select.selectedOptions?.[0])
    ) {
      return false;
    }

    const escolhido = document.getElementById(select.id + '_chosen') ||
      (select.nextElementSibling?.classList.contains('chosen-container')
        ? select.nextElementSibling
        : null);

    if (escolhido) {
      const texto = escolhido.querySelector('.chosen-single span')?.textContent;
      return !!texto && /^00\s*[-–—:]\s*nenhum\b/.test(normalizar(texto));
    }

    return true;
  }

  async function preencherSituacaoPISCOFINS() {
    for (let tentativa = 0; tentativa < 48; tentativa++) {
      const select = localizarSituacaoPISCOFINS();

      if (!select || select.disabled) {
        await esperar(250);
        continue;
      }

      const opcao = [...select.options].find(opcaoNenhumPISCOFINS);

      if (!opcao || !opcao.value) {
        await esperar(250);
        continue;
      }

      if (situacaoPISCOFINSConfirmada(select, opcao)) {
        console.log('[NFS-e] PIS/COFINS: 00 - Nenhum já selecionado.');
        return true;
      }

      if (select.value && select.value !== opcao.value) {
        console.log('[NFS-e] PIS/COFINS já preenchido. Não alterado.');
        return false;
      }

      select.value = opcao.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));

      if (window.jQuery) {
        window.jQuery(select).trigger('chosen:updated');
      }

      await esperar(300);

      if (situacaoPISCOFINSConfirmada(select, opcao)) {
        console.log('[NFS-e] PIS/COFINS: 00 - Nenhum selecionado.');
        return true;
      }

      const escolhido = document.getElementById(select.id + '_chosen') ||
        (select.nextElementSibling?.classList.contains('chosen-container')
          ? select.nextElementSibling
          : null);

      escolhido?.querySelector('.chosen-single')?.click();
      await esperar(150);

      const resultado = [...(escolhido?.querySelectorAll('.chosen-results li.active-result') || [])]
        .find(el => /^00\s*[-–—:]\s*nenhum\b/.test(normalizar(el.textContent)));

      resultado?.click();
      await esperar(250);

      if (situacaoPISCOFINSConfirmada(select, opcao)) {
        console.log('[NFS-e] PIS/COFINS: 00 - Nenhum confirmado.');
        return true;
      }

      return false;
    }

    console.warn('[NFS-e] Situação Tributária PIS/COFINS não localizada.');
    return false;
  }

  // =====================================
  // VALORES - RETENÇÃO = 0 - NÃO RETIDOS
  // =====================================

  function opcaoRetencaoNaoRetida(opcao) {
    return /^0\s*[-–—:]\s*pis\/cofins\/csll nao retidos\b/.test(
      normalizar(opcao?.textContent)
    );
  }

  function localizarRetencaoPISCOFINS() {
    const rotulo = [...document.querySelectorAll('label')].find(el =>
      normalizar(el.textContent).includes('tipo de retencao do pis/cofins/csll')
    );

    if (rotulo?.htmlFor) {
      const vinculado = document.getElementById(rotulo.htmlFor);
      if (vinculado?.tagName === 'SELECT') return vinculado;
    }

    if (rotulo) {
      let bloco = rotulo.parentElement;
      for (let nivel = 0; nivel < 4 && bloco; nivel++) {
        const campos = [...bloco.querySelectorAll('select')];
        if (campos.length === 1) return campos[0];
        bloco = bloco.parentElement;
      }
    }

    const identificados = [...document.querySelectorAll('select')].filter(s => {
      const chave = normalizar(s.id + ' ' + s.name).replace(/[^a-z0-9]/g, '');
      return chave.includes('retencao') &&
        (chave.includes('pis') || chave.includes('cofins') || chave.includes('csll')) &&
        !chave.includes('situacaotributaria');
    });

    if (identificados.length === 1) return identificados[0];

    const porOpcao = [...document.querySelectorAll('select')].filter(s =>
      [...s.options].some(opcaoRetencaoNaoRetida)
    );

    return porOpcao.length === 1 ? porOpcao[0] : null;
  }

  function retencaoConfirmada(select, opcao) {
    if (
      !select ||
      !opcao ||
      select.value !== opcao.value ||
      !opcaoRetencaoNaoRetida(select.selectedOptions?.[0])
    ) {
      return false;
    }

    const chosen = document.getElementById(select.id + '_chosen') ||
      (select.nextElementSibling?.classList.contains('chosen-container')
        ? select.nextElementSibling
        : null);

    if (!chosen) return true;

    return opcaoRetencaoNaoRetida({
      textContent: chosen.querySelector('.chosen-single span')?.textContent
    });
  }

  async function preencherRetencaoPISCOFINS() {
    for (let tentativa = 0; tentativa < 40; tentativa++) {
      const select = localizarRetencaoPISCOFINS();

      if (!select || select.disabled) {
        await esperar(250);
        continue;
      }

      const opcoes = [...select.options].filter(opcaoRetencaoNaoRetida);

      if (opcoes.length !== 1 || !opcoes[0].value) {
        await esperar(250);
        continue;
      }

      const opcao = opcoes[0];

      if (retencaoConfirmada(select, opcao)) return true;

      if (select.value && select.value !== opcao.value) {
        console.log('[NFS-e] Retenção já preenchida; não alterada.');
        return false;
      }

      select.value = opcao.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));

      if (window.jQuery) {
        window.jQuery(select).trigger('chosen:updated');
      }

      await esperar(250);

      if (retencaoConfirmada(select, opcao)) {
        console.log('[NFS-e] Retenção: 0 - Não Retidos confirmada.');
        return true;
      }

      const chosen = document.getElementById(select.id + '_chosen') ||
        (select.nextElementSibling?.classList.contains('chosen-container')
          ? select.nextElementSibling
          : null);

      chosen?.querySelector('.chosen-single')?.click();
      await esperar(150);

      const resultados = [...(chosen?.querySelectorAll('.chosen-results li.active-result') || [])]
        .filter(opcaoRetencaoNaoRetida);

      if (resultados.length === 1) {
        resultados[0].dispatchEvent(new MouseEvent('mouseup', {
          bubbles: true,
          cancelable: true,
          view: window
        }));

        await esperar(250);

        if (retencaoConfirmada(select, opcao)) return true;

        if (resultados[0].isConnected) resultados[0].click();

        await esperar(250);
      }

      const ok = retencaoConfirmada(select, opcao);

      if (!ok) console.warn('[NFS-e] Retenção não confirmada.');

      return ok;
    }

    console.warn('[NFS-e] Campo de retenção não localizado.');
    return false;
  }

  // =====================================
  // VALORES - ALÍQUOTA DO SIMPLES NACIONAL
  // =====================================

  function localizarRadioAliquotaSimples() {
    const alvo = normalizar('Informar alíquota do Simples Nacional');

    const textos = [...document.querySelectorAll('label, span, div, p')]
      .filter(el => normalizar(el.textContent) === alvo)
      .sort((a, b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length);

    for (const texto of textos) {
      const label = texto.closest('label');
      let radio = null;

      if (label?.htmlFor) {
        const vinculado = document.getElementById(label.htmlFor);
        if (vinculado?.matches('input[type="radio"]')) radio = vinculado;
      }

      if (!radio && label) {
        radio = label.querySelector('input[type="radio"]');
      }

      if (!radio) {
        const bloco = texto.closest('.radio, .radio-inline, .form-check, .custom-control, li') || texto.parentElement;
        const candidatos = bloco ? [...bloco.querySelectorAll('input[type="radio"]')] : [];
        if (candidatos.length === 1) radio = candidatos[0];
      }

      if (!radio && texto.previousElementSibling?.matches?.('input[type="radio"]')) {
        radio = texto.previousElementSibling;
      }

      if (radio && !radio.disabled) return radio;
    }

    return null;
  }

  async function marcarAliquotaSimplesNacional() {
    for (let tentativa = 0; tentativa < 40; tentativa++) {
      const radio = localizarRadioAliquotaSimples();

      if (!radio) {
        await esperar(250);
        continue;
      }

      if (radio.checked) {
        console.log('[NFS-e] Alíquota do Simples Nacional já marcada.');
        return true;
      }

      if (radio.name) {
        const relacionados = [...document.querySelectorAll('input[type="radio"]')]
          .filter(el => el.name === radio.name);

        if (relacionados.some(el => el !== radio && el.checked)) {
          console.log('[NFS-e] Outra opção já selecionada.');
          return false;
        }
      }

      radio.click();
      await esperar(150);

      if (radio.checked) {
        console.log('[NFS-e] Informar alíquota do Simples Nacional marcado.');
        return true;
      }
    }

    console.warn('[NFS-e] Não foi possível marcar alíquota do Simples Nacional.');
    return false;
  }

  // =====================================
  // PÁGINA FINAL - NFS-e EMITIDA
  // =====================================

  function ehPaginaSucessoNFSe() {
    const texto = normalizar(document.body?.innerText || '');
    return texto.includes('a nfs-e foi gerada com sucesso');
  }

  function extrairChaveAcesso() {
    const texto = document.body?.innerText || '';
    const match = texto.match(/Chave de Acesso:\s*([0-9]+)/i);
    return match ? match[1] : '';
  }

  function extrairNumeroNFSe() {
    const texto = document.body?.innerText || '';

    const padroes = [
      /Número\s+da\s+NFS-?e\s*[:\-]?\s*([0-9]+)/i,
      /NFS-?e\s+n[uú]mero\s*[:\-]?\s*([0-9]+)/i,
      /N[úu]mero\s*[:\-]?\s*([0-9]+)\s*(?:\r?\n|\s+)NFS-?e/i
    ];

    for (const padrao of padroes) {
      const match = texto.match(padrao);
      if (match) return match[1];
    }

    const elementos = [...document.querySelectorAll('td, th, div, span, p, strong, b, label')];

    for (const el of elementos) {
      const t = normalizar(el.textContent);
      if (!t.includes('numero') || !t.includes('nfs')) continue;

      const prox = el.nextElementSibling?.textContent?.trim();
      if (prox && /^\d+$/.test(prox)) return prox;

      const match = (el.textContent || '').match(/([0-9]{1,20})/);
      if (match) return match[1];
    }

    const clicaveis = [...document.querySelectorAll('a, button')];

    for (const el of clicaveis) {
      const fontes = [
        el.getAttribute('href'),
        el.getAttribute('onclick'),
        el.getAttribute('data-href'),
        el.getAttribute('data-url'),
        el.getAttribute('title'),
        el.textContent
      ].filter(Boolean);

      for (const fonte of fontes) {
        const match = String(fonte).match(/(?:numero|num|nfse)[^0-9]{0,10}([0-9]{1,20})/i);
        if (match) return match[1];
      }
    }

    return '';
  }

  function localizarAlertaSucesso() {
    return [...document.querySelectorAll('.alert, .alert-success, .messages, .message, div')]
      .find(el => normalizar(el.textContent).includes('a nfs-e foi gerada com sucesso')) || null;
  }

  function localizarBotoesDownload() {
    const alvos = [...document.querySelectorAll('a, button, input[type="button"], input[type="submit"]')];

    return alvos.filter(el => {
      if (el.closest('#' + ID_PAINEL_SUCESSO)) return false;

      const texto = normalizar(textoVisivel(el));

      if (!texto) return false;

      const chaves = [
        'download',
        'baixar',
        'pdf',
        'danfse',
        'imprimir',
        'visualizar'
      ];

      return chaves.some(ch => texto.includes(ch));
    });
  }

  function criarBotaoEspelho(orig) {
    const bt = document.createElement('button');
    bt.type = 'button';
    bt.textContent = (orig.textContent || orig.value || orig.title || 'Abrir').trim();
    bt.style.cssText = `
      padding: 10px 14px;
      background: #40549a;
      color: #fff;
      border: 0;
      border-radius: 6px;
      font-weight: 600;
      cursor: pointer;
      font-size: 13px;
    `;

    bt.addEventListener('click', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      orig.click();
    });

    return bt;
  }

  function atualizarPainelSucesso() {
    if (!ehPaginaSucessoNFSe()) return;

    const painelExistente = document.getElementById(ID_PAINEL_SUCESSO);
    const numero = extrairNumeroNFSe();
    const chave = extrairChaveAcesso();
    const downloads = localizarBotoesDownload();

    let painel = painelExistente;

    if (!painel) {
      painel = document.createElement('div');
      painel.id = ID_PAINEL_SUCESSO;
      painel.style.cssText = `
        margin: 14px 0;
        padding: 16px;
        background: #eef5ff;
        border: 1px solid #c8d7f2;
        border-radius: 8px;
        font-family: Arial, sans-serif;
      `;
    }

    painel.innerHTML = '';

    const titulo = document.createElement('div');
    titulo.textContent = 'ATALHOS DA NFS-e EMITIDA';
    titulo.style.cssText = `
      font-size: 14px;
      font-weight: 700;
      color: #40549a;
      margin-bottom: 10px;
    `;
    painel.appendChild(titulo);

    const info = document.createElement('div');
    info.style.cssText = `
      display: flex;
      flex-wrap: wrap;
      gap: 18px;
      margin-bottom: 12px;
      font-size: 14px;
      color: #1f2937;
    `;

    const itemNumero = document.createElement('div');
    itemNumero.innerHTML = `<strong>Número da NFS-e:</strong> ${numero || 'não localizado na tela'}`;
    info.appendChild(itemNumero);

    if (chave) {
      const itemChave = document.createElement('div');
      itemChave.innerHTML = `<strong>Chave de acesso:</strong> ${chave}`;
      info.appendChild(itemChave);
    }

    painel.appendChild(info);

    const acoes = document.createElement('div');
    acoes.style.cssText = `
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    `;

    if (downloads.length) {
      const unicos = [];
      const vistos = new Set();

      for (const item of downloads) {
        const assinatura = normalizar(textoVisivel(item));
        if (!assinatura || vistos.has(assinatura)) continue;
        vistos.add(assinatura);
        unicos.push(item);
      }

      unicos.forEach(orig => {
        acoes.appendChild(criarBotaoEspelho(orig));
      });
    } else {
      const aviso = document.createElement('div');
      aviso.textContent = 'Botões de download ainda não localizados.';
      aviso.style.cssText = `
        color: #6b7280;
        font-size: 13px;
      `;
      acoes.appendChild(aviso);
    }

    painel.appendChild(acoes);

    const alerta = localizarAlertaSucesso();

    if (alerta) {
      alerta.insertAdjacentElement('afterend', painel);
    } else {
      const referencia = document.querySelector('.container, .container-fluid, main, body');
      referencia?.insertAdjacentElement('afterbegin', painel);
    }
  }

  function observarPaginaSucesso() {
    let timer = null;

    const rodar = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        atualizarPainelSucesso();
      }, 250);
    };

    const observer = new MutationObserver(rodar);

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    rodar();
    setTimeout(rodar, 1000);
    setTimeout(rodar, 2500);
  }


  // =====================================
  // PAINEL OCS - FLUXO AUTOMÁTICO ATÉ REVISÃO
  // =====================================
  // Os dados ficam apenas nesta aba (sessionStorage). Não emite NFS-e.
  const CHAVE_FLUXO = 'ocs_nfse_fluxo_352';
  const ID_PAINEL_RAPIDO = 'ocs-nfse-rapido';
  let fluxoExecutando = false;
  let fluxoAgendado = false;
  let fluxoCancelado = false;

  function lerFluxo() {
    try { return JSON.parse(sessionStorage.getItem(CHAVE_FLUXO) || 'null'); }
    catch (_) { return null; }
  }
  function salvarFluxo(dados) {
    sessionStorage.setItem(CHAVE_FLUXO, JSON.stringify(dados));
  }
  const CHAVE_PROGRESSO = 'ocs_nfse_progresso_352';
  function progressoOCS(n, texto, erro=false){
    const estado={n,texto,erro}; sessionStorage.setItem(CHAVE_PROGRESSO,JSON.stringify(estado));
    renderProgressoOCS(estado);
  }
  function renderProgressoOCS(e){
    if(!e){try{e=JSON.parse(sessionStorage.getItem(CHAVE_PROGRESSO)||'null');}catch{}}
    e=e||{n:0,texto:'Aguardando dados'};
    const p=document.getElementById(ID_PAINEL_RAPIDO);if(!p)return;
    const b=p.querySelector('[data-ocs="progresso"]'), t=p.querySelector('[data-ocs="progressoTexto"]');
    if(b){b.value=e.n;b.style.accentColor=e.erro?'#b91c1c':'#334c8e';}if(t)t.textContent=e.n+'% · '+e.texto;
  }
  function mensagemFluxo(mensagem, tipo = 'info') {
    const el = document.querySelector('#' + ID_PAINEL_RAPIDO + ' [data-ocs="status"]');
    if (el) {
      el.textContent = mensagem;
      el.style.color = tipo === 'erro' ? '#b91c1c' : tipo === 'ok' ? '#166534' : '#334155';
    }
    if(tipo==='erro'){let e;try{e=JSON.parse(sessionStorage.getItem(CHAVE_PROGRESSO)||'null');}catch{} progressoOCS(e?.n||0,mensagem,true);}
    console.log('[NFS-e OCS]', mensagem);
  }
  function pararFluxo(mensagem) {
    const f = lerFluxo();
    if (f) salvarFluxo({ ...f, ativo: false, erro: mensagem });
    mensagemFluxo(mensagem, 'erro');
  }
  function campoPorNome(termos, seletor = 'input,textarea') {
    const candidatos = [...document.querySelectorAll(seletor)]
      .filter(el => !el.closest('#' + ID_PAINEL_RAPIDO) && !el.disabled && !el.readOnly && el.getClientRects().length && el.type !== 'hidden');
    const normalizados = termos.map(normalizar);
    const correspondentes = candidatos.filter(el => {
      const rotulos = el.labels ? [...el.labels].map(l => l.textContent).join(' ') : '';
      const texto = normalizar([el.id, el.name, el.placeholder, el.getAttribute('aria-label'), rotulos].join(' '));
      return normalizados.some(t => texto.includes(t));
    });
    return correspondentes.length === 1 ? correspondentes[0] : null;
  }
  function preencherCampo(campo, valor) {
    if (!campo || campo.disabled || campo.readOnly) return false;
    const proto = campo.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(campo, String(valor)); else campo.value = String(valor);
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.dispatchEvent(new Event('change', { bubbles: true }));
    campo.dispatchEvent(new Event('blur', { bubbles: true }));
    return String(campo.value).trim() === String(valor).trim();
  }
  function selecionarRadioPorRotulo(termos, valor) {
    const alvos = [...document.querySelectorAll('input[type="radio"]')].filter(r => {
      const rotulos = r.labels ? [...r.labels].map(l => l.textContent).join(' ') : '';
      return termos.some(t => normalizar(rotulos).includes(normalizar(t))) && normalizar(rotulos).includes(normalizar(valor));
    });
    if (alvos.length === 1) { if (!alvos[0].checked) alvos[0].click(); return alvos[0].checked; }
    return false;
  }
  function proximoSeguro() {
    if (/\/DPS\/(Pessoas|Servico|Tributacao)(?:\/|$)/.test(location.pathname)) {
      const b=document.getElementById('btnAvancar');
      if(b && !b.disabled && b.getAttribute('aria-disabled')!=='true' && b.getClientRects().length && normalizar(b.textContent || b.value).trim().startsWith('avancar')) return b;
    }
    const candidatos = [...document.querySelectorAll('button, input[type="submit"], a')].filter(el => {
      if (el.closest('#' + ID_PAINEL_RAPIDO) || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
      if (el.offsetWidth === 0 && el.offsetHeight === 0) return false;
      const texto = normalizar([el.textContent, el.value, el.title].join(' ')).trim();
      // Nunca permitir ações de emissão, confirmação ou conclusão.
      if (/emitir|gerar|finalizar|confirmar|enviar|assinar|salvar/.test(texto)) return false;
      return /^(avancar|proximo|continuar|avancar para servico|avancar para valores)(\s*[›»>→])?$/.test(texto);
    });
    return candidatos.length === 1 ? candidatos[0] : null;
  }
  async function avancarEtapa(caminhoEsperado) {
    const botao = proximoSeguro();
    if (!botao) { pararFluxo('Não localizei um único botão seguro de Avançar. Avance manualmente para continuar.'); return false; }
    const anterior = location.pathname;
    mensagemFluxo('Avançando para a próxima etapa...');
    salvarFluxo({...lerFluxo(),etapa:caminhoEsperado});
    botao.click();
    for (let i = 0; i < 36; i++) {
      if (fluxoCancelado) return false;
      await esperar(250);
      if (location.pathname.includes(caminhoEsperado)) return true;
      if (location.pathname !== anterior) return true;
    }
    // Alguns formulários validam sem navegar: não insistir no clique.
    pararFluxo('O portal não avançou. Verifique mensagens de validação e avance manualmente.');
    return false;
  }
  function mesOCS(){const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1);}
  function taxasOCS(){try{const t=JSON.parse(localStorage.getItem('ocs_taxas_351')||'{}');return t.mes===mesOCS()?t:{mes:mesOCS(),iss:{}};}catch{return {mes:mesOCS(),iss:{}};}}
  function obterDadosPainel() {
    const p=document.getElementById(ID_PAINEL_RAPIDO);
    const v=k=>p.querySelector('[data-ocs="'+k+'"]')?.value?.trim()||'';
    const itens=[...p.querySelectorAll('[data-item]')].map(r=>{const get=k=>r.querySelector('[data-k="'+k+'"]')?.value||'';return {tipo:get('tipo'),quantidade:Number(get('q')),endereco:get('end').trim(),unitario:get('unit'),dias:get('dias'),livre:get('livre').trim()};});
    const br=n=>n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
    const descricao=itens.map(i=>{const fim=` (${i.endereco}), VALOR UNITÁRIO R$ ${br(Number.isFinite(numeroValor(i.unitario))?numeroValor(i.unitario):0)}.`;switch(i.tipo){case 'remocao':return `PRESTAÇÃO DE SERVIÇO DE REMOÇÃO DE ENTULHO COM CAÇAMBAS ESTACIONÁRIAS.\nQUANTIDADE (${i.quantidade}) VIAGEM(NS) DE ENTULHO`+fim;case 'renovacao':return `RENOVAÇÃO DO PERÍODO DE LOCAÇÃO DE CAÇAMBAS ESTACIONÁRIAS. QUANTIDADE (${i.quantidade}) CAÇAMBA(S),`+fim;case 'perdida':return `COBRANÇA REFERENTE À VIAGEM PERDIDA. QUANTIDADE (${i.quantidade}) VIAGEM(NS)`+fim;case 'danificada':return `COBRANÇA REFERENTE À CAÇAMBA ESTACIONÁRIA DANIFICADA. QUANTIDADE (${i.quantidade}) CAÇAMBA(S)`+fim;default:return i.endereco&&!/\bQUANTIDADE\s*[:(]/i.test(i.livre)?i.livre.replace(/\s+/g,' ').trim().replace(/[.]+$/,'').toLocaleUpperCase('pt-BR')+'. QUANTIDADE ('+String(i.quantidade).padStart(2,'0')+')'+fim:i.livre;}}).join('\n\n');
    const centavos=itens.reduce((a,i)=>a+(Number.isFinite(i.quantidade)?i.quantidade:0)*Math.round((Number.isFinite(numeroValor(i.unitario))?numeroValor(i.unitario):0)*100),0);
    return {preservarEnderecoPortal:p.dataset.importacaoOficial==='1',documento:v('documento').replace(/\D/g,''),tomador:v('tomador'),endCadastro:Object.fromEntries(camposEnderecoOCS.map(([k])=>[k,v('cad-'+k)])),municipio:v('municipio'),itens,descricao,valor:br(centavos/100),iss:p.querySelector('[data-ocs="iss"]').checked,taxaISS:v('taxaISS'),simples:v('simples'),mes:mesOCS(),};
  }
  function numeroValor(texto) {
    const s = String(texto).replace(/[^\d,.]/g, '').trim();
    if (!s) return NaN;
    const n = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
    return Number.isFinite(n) ? n : NaN;
  }
  function formatarMoedaCampo(campo, numero) {
    const atual = campo.value || '';
    // Usa formato já apresentado pelo portal quando possível.
    return /,/.test(atual) || /money|moeda|valor/i.test(campo.className)
      ? numero.toFixed(2).replace('.', ',') : numero.toFixed(2);
  }
  async function preencherNumeroSeguro(c,n){
    if(!c||!Number.isFinite(n))return false;
    for(const v of [n.toFixed(2).replace('.',','),String(Math.round(n*100)),n.toFixed(2)]){
      if(Math.abs(numeroValor(c.value)-n)<0.005)return true;
      preencherCampo(c,''); preencherCampo(c,v); await esperar(350);
      if(Math.abs(numeroValor(c.value)-n)<0.005)return true;
    }
    return false;
  }
  function validarDados(d){
    if(![11,14].includes(d.documento.length))return 'Informe CPF/CNPJ válido.';
    if(!MUNICIPIOS.some(m=>m.busca===d.municipio))return 'Selecione o município.';
    if(!d.itens.length||d.itens.some(i=>!Number.isInteger(i.quantidade)||i.quantidade<1||!(numeroValor(i.unitario)>0)||(i.tipo==='personalizada'?!i.livre:!i.endereco)))return 'Confira quantidade, valor, endereço/descrição de cada item.';
    if(!(numeroValor(d.simples)>0&&numeroValor(d.simples)<=100))return 'Informe a alíquota do Simples vigente.';
    if(d.iss&&!(numeroValor(d.taxaISS)>0&&numeroValor(d.taxaISS)<=100))return 'Informe a alíquota de ISS vigente.';
    return '';
  }
  // Normaliza somente o número do imóvel imediatamente antes do CEP (ou município).
  function normalizarNumeroEnderecoOCS(endereco){
    return String(endereco).replace(/(,\s*)0+(\d+)(?=\s*,\s*(?:\d{5}-?\d{3}\b|(?:Diadema|São Bernardo do Campo|São Paulo)\b))/i,'$1$2');
  }
  function interpretarPedidoOCS(linhas){
    const texto=linhas.join('\n');
    const cab=texto.split(/INFORMA[CÇ][ÕO]ES DO PEDIDO/i)[0];
    const campo=re=>cab.match(re)?.[1]?.trim()||'';
    const id=campo(/N\s*[º°o.]?\s*Pedido\s*:?\s*([\d.]+\.[A-Z0-9]+)/i);
    const documento=campo(/CPF\s*\/\s*CNPJ\s*:\s*([\d.\/-]+)/i).replace(/\D/g,'');
    const nome=campo(/^Nome\s*:\s*(.+)$/im);
    const endereco=normalizarNumeroEnderecoOCS(campo(/^Endere[cç]o\s*:\s*(.+)$/im));
    const total=campo(/Total\s*\(\s*R\$\s*\)\s*:?\s*R\$\s*([\d.,]+)/i);
    const m=MUNICIPIOS.find(m=>normalizar(endereco).replace(/\s*-\s*sp$/i,'').endsWith(normalizar(m.busca.split('/')[0])));
    if(!id||![11,14].includes(documento.length)||!nome||!endereco||!m||!(numeroValor(total)>0))throw Error('Cabeçalho do pedido incompleto ou município não suportado.');
    const tabela=texto.split(/Itens do Pedido/i)[1]?.split(/ORIENTA[CÇ][ÕO]ES GERAIS/i)[0];
    if(!tabela)throw Error('Tabela do pedido não localizada.');
    const itens=[];let desconto=false;
    for(const l of tabela.split('\n')){
      const d=l.match(/^Desconto\s*\(\s*-\s*R\s*\$\s*\)\s*R\s*\$\s*([\d.,]+)\s*$/i);
      if(d){desconto=true;if(numeroValor(d[1])!==0)throw Error('Pedido com desconto: confira manualmente.');continue;}
      if(/^Subtotal|^Total\s*\(|^Descri[cç][aã]o/i.test(l))continue;
      const r=l.match(/^Ca[cç]amba\s+\d+(?:[,.]\d+)?\s*m[³3]\s+.*?\s+(\d+(?:[,.]\d+)?)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)$/i);
      if(!r){if(/R\$\s*\d/.test(l))throw Error('Item do pedido não reconhecido: '+l);continue;}
      const q=numeroValor(r[1]),u=numeroValor(r[2]),t=numeroValor(r[3]);
      if(!Number.isInteger(q)||q<1||!Number.isFinite(u)||!Number.isFinite(t)||u<0||Math.abs(q*u-t)>0.005)throw Error('Quantidade ou valor divergente no pedido.');
      if(u===0&&t===0)continue;
      const anterior=itens.find(i=>numeroValor(i.unitario)===u);if(anterior)anterior.quantidade+=q;else itens.push({tipo:'remocao',endereco,quantidade:q,unitario:r[2]});
    }
    if(!desconto||!itens.length||Math.abs(itens.reduce((n,i)=>n+i.quantidade*numeroValor(i.unitario),0)-numeroValor(total))>0.005)throw Error('Total ou desconto do pedido não confirmado.');
    // O comprovante não distingue endereço cadastral do local do serviço e pode omitir CEP.
    // Nunca usar esse endereço como cadastro oficial automaticamente.
    return {id,documento,nome,municipio:m.busca,itens,total,endCadastro:{},tipoDocumento:'pedido'};
  }
  function interpretarFaturaOCS(texto,tipo){
    const linhas=texto.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[‐‑‒–—−]/g,'-').replace(/[^\S\n]+/g,' ').split(/\n/).map(x=>x.trim()).filter(Boolean);
    const pedido=linhas.some(l=>/COMPROVANTE\s+DO\s+PEDIDO/i.test(l));
    if(tipo==='pedido'&&!pedido)throw Error('Selecione um comprovante de pedido.');
    if(tipo==='fatura'&&pedido)throw Error('Use o botão Importar pedido.');
    if(pedido)return interpretarPedidoOCS(linhas);
    const campo=(re)=>linhas.map(x=>x.match(re)).find(Boolean)?.[1]?.trim()||'';
    const id=campo(/^FATURA\s+N\s*[º°o.]?\s*(\S+)/i), documento=campo(/^CPF\s*\/\s*CNPJ\s*:\s*([\d.\/-]+)/i).replace(/\D/g,'');
    const nome=campo(/^Cliente\s*:\s*(.+)/i);
    // NFKC e remoção de marcas combinantes apenas para localizar o rótulo.
    const cabecalho=linhas.join(' ').split(/DETALHES\s+DA\s+FATURA|LISTA\s+DE\s+ITENS|\bPedido\s*:?\s+\d/i)[0];
    const rotulo=/E\s*n\s*d\s*e\s*r\s*e\s*[cç]\s*o\s*:/i;
    const pos=cabecalho.match(rotulo);
    const end=pos?cabecalho.slice(pos.index+pos[0].length).trim():'';
    const a=end.match(/^(.+?),\s*([^,]+?),\s*((?:\d\s*){5}-?\s*(?:\d\s*){3})\s*[-,/]\s*([^,;/]+?)\s*[-,/]\s*SP\b/i);
    const total=campo(/^Total\s*\(\s*R\$\s*\)\s*:\s*R\$\s*([\d.,]+)/i);
    if(!id||![11,14].includes(documento.length)||!nome||!a||!(numeroValor(total)>0))throw Error('Cabeçalho da fatura incompleto: '+[!id?'número':'',![11,14].includes(documento.length)?'CPF/CNPJ':'',!nome?'cliente':'',!a?'endereço (texto lido: '+(end.slice(0,180)||'não localizado')+')':'',!(numeroValor(total)>0)?'total':''].filter(Boolean).join(', ')+'.');
    const itens=[];let endereco='', municipio='', pedidoTotal=0, somaPedido=0, pendentes=[], ultimoSimples=null, tabela=false, observacao=false;
    const fecharPedido=()=>{if(endereco&&Math.abs(somaPedido-pedidoTotal)>0.005)throw Error('Total do pedido divergente: itens R$ '+somaPedido.toFixed(2)+' / pedido R$ '+pedidoTotal.toFixed(2)+'.');};
    for(const original of linhas){
      const pedido=original.match(/^Pedido\s*:?\s+\S+:\s*(.+?)\s+R\$\s*([\d.,]+)$/i);
      if(pedido){fecharPedido();endereco=normalizarNumeroEnderecoOCS(pedido[1]);pedidoTotal=numeroValor(pedido[2]);somaPedido=0;pendentes=[];ultimoSimples=null;tabela=false;observacao=false;const m=MUNICIPIOS.find(m=>normalizar(endereco).endsWith(normalizar(m.busca.replace('/SP',' - SP'))));if(!m||municipio&&municipio!==m.busca)throw Error('Município não suportado ou pedidos em municípios diferentes.');municipio=m.busca;continue;}
      if(/^C[ÁA]LCULOS$/i.test(original)){fecharPedido();break;}
      if(!endereco)continue;
      if(/^Descri[cç][aã]o\s+Vol/i.test(original)){tabela=true;continue;}
      const desconto=original.match(/Desconto\s*\(\s*-\s*R\s*\$\s*\)\s*R\s*\$\s*([\d.,]+)\s*$/i);
      if(desconto&&numeroValor(desconto[1])!==0)throw Error('Fatura com desconto: confira manualmente.');
      const l=desconto?original.slice(0,desconto.index).trim():original;
      if(!l){if(desconto){observacao=true;pendentes=[];ultimoSimples=null;}continue;}
      if(!tabela||observacao)continue;
      if(/^Desconto\b/i.test(l))throw Error('Linha de desconto não reconhecida: '+l);
      // A descrição pode estar em outra linha, antes da linha de valores.
      const prefixoCacamba=/^Ca[cç]amba\s+(?:[A-Z]{1,8}\s*-\s*\d+\s+)?\d+(?:[,.]\d+)?\s*m[³3](?=\s|$)/i;
      const linhaCacamba=prefixoCacamba.test(l)|| (pendentes.some(p=>prefixoCacamba.test(p)) && /^(?:\d+\s+)?\d+(?:[,.]\d+)?\s*m[³3]\s+/i.test(l));
      const r=linhaCacamba?l.match(/(?:^|\s)(\d+(?:[,.]\d+)?)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)$/i):null;
      const simples=!r&&!observacao?l.match(/^(?:(.+?)\s+)?(\d+(?:[,.]\d+)?)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)$/i):null;
      if(r||simples){const v=r||simples, offset=r?0:1;const q=numeroValor(v[1+offset]),u=numeroValor(v[2+offset]),t=numeroValor(v[3+offset]);if(!Number.isInteger(q)||q<1||!Number.isFinite(u)||!Number.isFinite(t)||u<0||Math.abs(q*u-t)>0.005)throw Error('Quantidade ou valor divergente.');
        if(u===0&&t===0){pendentes=[];ultimoSimples=null;continue;}
        if(r){itens.push({tipo:'remocao',endereco,quantidade:q,unitario:v[2]});ultimoSimples=null;}
        else{const titulo=[...pendentes,simples[1]].filter(Boolean).join(' ').trim();if(!titulo)throw Error('Item simples sem descrição identificada.');if(/^Caçamba\s+.*\bm3\b/i.test(titulo))throw Error('Formato de caçamba não reconhecido.');ultimoSimples={tipo:'personalizada',endereco,quantidade:q,unitario:v[3],livre:titulo};itens.push(ultimoSimples);}
        pendentes=[];somaPedido+=t;continue;}
      if(ultimoSimples&&!observacao){ultimoSimples.livre+=' '+l;}else if(prefixoCacamba.test(l)||!itens.length||somaPedido===0){if(!/^COLETAS:|^A\/B\s*-|^Argamassa|^Cerâmicos|^Plástico/i.test(l))pendentes.push(l);}
      if(desconto)observacao=true;
    }fecharPedido();
    if(!itens.length||Math.abs(itens.reduce((n,i)=>n+i.quantidade*numeroValor(i.unitario),0)-numeroValor(total))>0.005)throw Error('Itens não correspondem ao total da fatura.');
    const agrupados=new Map();
    for(const [idx,i] of itens.entries()){const chave=JSON.stringify([i.tipo,normalizar(i.endereco),numeroValor(i.unitario),i.tipo==='personalizada'?idx:null]);const anterior=agrupados.get(chave);if(anterior)anterior.quantidade+=i.quantidade;else agrupados.set(chave,{...i});}
    return {id,documento,nome,municipio,itens:[...agrupados.values()],total,endCadastro:{CEP:a[3].replace(/\D/g,''),Logradouro:a[1].trim(),Numero:a[2].trim(),Municipio:a[4].trim()+'/SP'}};
  }
  function consolidarFaturasOCS(faturas){
    if(faturas.length<2)throw Error('Selecione pelo menos duas faturas.');
    const primeira=faturas[0], ids=new Set(), grupos=new Map();let total=0, seq=0;
    const chaveCadastro=x=>JSON.stringify([x.CEP,normalizar(x.Logradouro),String(x.Numero).replace(/^0+(?=\d)/,''),normalizar(x.Municipio)]);
    for(const f of faturas){
      if(f.documento!==primeira.documento||f.documento.length!==14)throw Error('Todas as faturas devem pertencer ao mesmo CNPJ.');
      if(f.municipio!==primeira.municipio)throw Error('Municípios de serviço diferentes: emita notas separadas.');
      if(chaveCadastro(f.endCadastro)!==chaveCadastro(primeira.endCadastro))throw Error('Endereços cadastrais divergentes: confira antes de consolidar.');
      if(ids.has(f.id))throw Error('Fatura duplicada: '+f.id);ids.add(f.id);
      const cent=Math.round(numeroValor(f.total)*100);let soma=0;
      for(const item of f.itens){
        const i={...item,endereco:normalizarNumeroEnderecoOCS(item.endereco)}, u=Math.round(numeroValor(i.unitario)*100);
        if(!Number.isSafeInteger(u)||u<=0||!Number.isSafeInteger(i.quantidade)||i.quantidade<1)throw Error('Item inválido: '+f.id);
        soma+=u*i.quantidade;
        const chave=JSON.stringify([i.tipo,normalizar(i.endereco),u,i.tipo==='personalizada'?seq++:null]);
        const anterior=grupos.get(chave);if(anterior)anterior.quantidade+=i.quantidade;else grupos.set(chave,i);
      }
      if(soma!==cent)throw Error('Total divergente: '+f.id);total+=cent;
    }
    if(!Number.isSafeInteger(total)||total<=0)throw Error('Total consolidado inválido.');
    return {...primeira,id:[...ids].join(' + '),itens:[...grupos.values()],total:(total/100).toFixed(2).replace('.',','),faturas:faturas.map(f=>({id:f.id,total:f.total}))};
  }
  async function lerPDFOCS(file,tipo){
    if(!file||file.size>20*1024*1024)throw Error('Selecione um PDF de até 20 MB.');
    const lib=globalThis.pdfjsLib;if(!lib)throw Error('Biblioteca PDF indisponível.');
    if (!globalThis.pdfjsWorker?.WorkerMessageHandler) throw Error('Componente PDF não carregado pelo Tampermonkey. Reinstale o script.');
    // PDF.js detecta o WorkerMessageHandler pré-carregado e usa o fake worker local.
    lib.GlobalWorkerOptions.workerSrc='';
    const pdf=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false}).promise;
    try{const paginas=[];for(let n=1;n<=pdf.numPages;n++){const pg=await pdf.getPage(n),ct=await pg.getTextContent();const rows=[];for(const i of ct.items){if(!i.str?.trim())continue;const y=i.transform[5];let row=rows.find(r=>Math.abs(r.y-y)<2);if(!row){row={y,items:[]};rows.push(row);}row.items.push(i);}paginas.push(rows.sort((a,b)=>b.y-a.y).map(r=>r.items.sort((a,b)=>a.transform[4]-b.transform[4]).map(i=>i.str.trim()).join(' ')).join('\n'));}const texto=paginas.join('\n');try{return interpretarFaturaOCS(texto,tipo);}catch(e){const blob=new Blob([texto],{type:'text/plain;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='diagnostico-fatura-OCS.txt';link.textContent='Baixar diagnóstico da leitura (TXT)';link.style.cssText='display:block;padding:8px;color:#233e78;text-decoration:underline';const area=document.querySelector('[data-ocs=progressoArea]');if(area){area.querySelector('[data-ocs-diagnostico]')?.remove();link.dataset.ocsDiagnostico='1';area.append(link);link.addEventListener('click',()=>setTimeout(()=>{URL.revokeObjectURL(url);link.remove();},1000),{once:true});}else URL.revokeObjectURL(url);throw e;}}finally{await pdf.destroy();}
  }
  // Fila local: somente dados interpretados, sem guardar os PDFs.
  const CHAVE_LOTE='ocs_nfse_lote_3528';
  const lerLote=()=>{try{return JSON.parse(localStorage.getItem(CHAVE_LOTE)||'null');}catch{return null;}};
  const salvarLote=q=>localStorage.setItem(CHAVE_LOTE,JSON.stringify(q));
  const donoLote=()=>{let id=sessionStorage.getItem('ocs_lote_aba');if(!id){id=crypto.randomUUID();sessionStorage.setItem('ocs_lote_aba',id);}return id;};
  function loteAtivo(){const q=lerLote();return q&&q.indice<q.itens.length?q:null;}
  function registrarSucessoLote(){
    const q=loteAtivo(), f=lerFluxo();
    if(!q||q.dono!==donoLote()||q.estado!=='processando'||f?.loteId!==q.itens[q.indice].id||f.etapa!=='revisao'||!(ehPaginaSucessoNFSe()||(/\/DPS\/NFSe\/Index/i.test(location.pathname)&&document.querySelector('a#btnNovaNFSe[href="/EmissorNacional/DPS/Pessoas"]'))))return;
    const chave=extrairChaveAcesso();
    if(chave&&q.chaves.includes(chave))return;
    q.estado='emitida';q.comprovante={id:f.loteId,chave};salvarLote(q);
  }
  function concluirItemLote(q){
    if(q.comprovante?.chave)q.chaves.push(q.comprovante.chave);
    delete q.comprovante;q.indice++;q.estado='aguardando';salvarLote(q);
    sessionStorage.removeItem(CHAVE_FLUXO);sessionStorage.removeItem(CHAVE_PROGRESSO);
  }
  function observarNovaEmissao(){
    document.addEventListener('click',e=>{
      if(e.isTrusted&&e.target.closest?.('#btnNovaNFSe'))registrarSucessoLote();
    },true);
    // O clique em Nova NFS-e registra a conclusão antes da navegação.
  }
  observarNovaEmissao();
  function criarPainelRapido() {
    if (document.getElementById(ID_PAINEL_RAPIDO)) return;
    const filaInicial=loteAtivo();
    if(location.pathname.includes("/DPS/Pessoas")&&filaInicial?.dono===donoLote()&&filaInicial.estado==='emitida'&&filaInicial.comprovante?.id===filaInicial.itens[filaInicial.indice].id)concluirItemLote(filaInicial);
    let f = lerFluxo();
    if(location.pathname.includes('/DPS/Pessoas') && (!f?.ativo || f.etapa!=='iniciada') && !f?.loteId){sessionStorage.removeItem(CHAVE_FLUXO);sessionStorage.removeItem(CHAVE_PROGRESSO);f=null;}
    const d = (location.pathname.includes("/DPS/Pessoas") && !f?.ativo ? {} : f?.dados) || {};
    const painel = document.createElement('section');
    painel.id = ID_PAINEL_RAPIDO;
    painel.style.cssText = 'position:fixed;right:18px;top:100px;width:450px;max-width:calc(100vw - 24px);max-height:85vh;overflow:hidden;display:flex;flex-direction:column;z-index:2147483646;background:#fff;border:1px solid #b8c6dc;border-radius:12px;box-shadow:0 12px 35px #0003;font:13px Arial,sans-serif;color:#1e293b;';
    painel.innerHTML = `
      <div data-ocs="cabecalho" style="background:#334c8e;color:#fff;padding:12px;cursor:default;flex-shrink:0;display:flex;justify-content:space-between;align-items:center;user-select:none">
        <strong>OCS <span class="ocs-subtitle">/ Emissão rápida</span> <small>3.5.38</small></strong><span class="ocs-window-actions"><button type="button" data-ocs="alternar" title="Minimizar" aria-label="Minimizar"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/></svg></button><button type="button" data-ocs="fechar" title="Fechar e suspender automação" aria-label="Fechar e suspender automação"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 6 12 12M18 6 6 18"/></svg></button></span>
      </div>
      <div data-ocs="progressoArea" style="padding:8px 12px;background:#f1f5f9;flex-shrink:0"><div data-ocs="progressoTexto" role="status" style="font-size:12px;margin-bottom:4px"></div><progress data-ocs="progresso" max="100" value="0" style="width:100%;height:12px;accent-color:#334c8e"></progress></div>
      <div data-ocs="corpo" style="padding:12px;display:grid;gap:8px;min-height:0;overflow-y:auto;overflow-x:hidden;flex:1 1 auto;align-content:start">
        <div style="grid-column:1/-1;display:flex;gap:8px;justify-content:flex-start;flex-wrap:wrap"><button type="button" data-ocs="importar" style="width:auto;min-width:0;padding:6px 12px;font-size:12px;background:#233e78;color:white">Importar fatura</button><button type="button" data-ocs="importarPedido" style="width:auto;min-width:0;padding:6px 12px;font-size:12px;background:#233e78;color:white">Importar pedido</button><button type="button" data-ocs="lote" style="width:auto;padding:6px 12px;font-size:12px;background:#233e78;color:white">Emissão em lote</button></div><div data-ocs="fila" style="grid-column:1/-1;background:#e8eef9;padding:10px;border-radius:8px" hidden></div><input type="file" data-ocs="pdf" accept="application/pdf,.pdf" hidden><label>CPF / CNPJ<input data-ocs="documento" inputmode="numeric" autocomplete="off" style="width:100%;box-sizing:border-box;padding:8px" /></label>
        <label>Razão social (somente se não localizada)<input data-ocs="tomador" autocomplete="off" style="width:100%;box-sizing:border-box;padding:8px" /></label>
        <div data-ocs="endCadastro" style="display:grid;grid-template-columns:1fr 1fr;gap:6px"></div><label>Município do serviço<select data-ocs="municipio" style="width:100%;padding:8px"><option value="">Selecione...</option>
          <option value="Diadema/SP">Diadema/SP</option><option value="São Bernardo do Campo/SP">São Bernardo do Campo/SP</option><option value="São Paulo/SP">São Paulo/SP</option></select></label>
        <div data-ocs="itens"></div><button type="button" data-ocs="add">+ Adicionar serviço</button>
        <label>Descrição gerada<textarea data-ocs="preview" readonly rows="5" style="width:100%"></textarea></label>
        <strong data-ocs="total"></strong>
        <label><input type="checkbox" data-ocs="iss"> Reter ISS pelo tomador</label>
        <label data-ocs="issbox">Alíquota ISS (%)<input data-ocs="taxaISS" style="width:100%"></label>
        <label>Alíquota Simples Nacional (%)<input data-ocs="simples" style="width:100%"></label>
        <small>Alíquotas reaproveitadas apenas no mês atual. Confira os percentuais vigentes.</small>
        <small data-ocs="codigo" style="background:#eff6ff;padding:8px;border-radius:5px">Tributação 07.09.01 · NBS 124033200</small>
        <button type="button" data-ocs="iniciar" style="background:#334c8e;color:#fff;border:0;border-radius:6px;padding:11px;cursor:pointer;font-weight:bold">Iniciar preenchimento</button>
        <button type="button" data-ocs="limpar">Limpar painel</button>
        <button type="button" data-ocs="cancelar" style="background:#fff;border:1px solid #b8c6dc;border-radius:6px;padding:8px;cursor:pointer">Parar automação</button>
        <div data-ocs="status" role="status" style="font-size:12px;line-height:1.5">Aguardando dados.</div>
        <small style="color:#64748b">A emissão da nota nunca é acionada automaticamente. Confira todos os campos na revisão.</small>
      </div>`;
    const css=document.createElement('style');
    css.id='ocs-modern-style';
    css.textContent=`
#ocs-nfse-rapido {font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif!important;background:#f4f7fb!important;color:#172b4d!important;border:0!important;}
#ocs-nfse-rapido * {box-sizing:border-box;}
#ocs-nfse-rapido [hidden]{display:none!important;}
#ocs-nfse-rapido [data-ocs="cabecalho"]{background:#233e78!important;padding:12px 20px!important;min-height:54px;}
#ocs-nfse-rapido [data-ocs="cabecalho"] strong{font-size:16px;letter-spacing:.2px;}
#ocs-nfse-rapido .ocs-subtitle{font-weight:500;color:#dbeafe;}
#ocs-nfse-rapido [data-ocs="cabecalho"] small{font-size:11px;margin-left:8px;color:#c5d5f5;}
#ocs-nfse-rapido .ocs-window-actions{display:flex;gap:6px;}
#ocs-nfse-rapido .ocs-window-actions button{display:grid;place-items:center;width:34px;height:34px;padding:0!important;background:#ffffff18!important;color:white!important;border:0!important;}
#ocs-nfse-rapido .ocs-window-actions button:hover{background:#ffffff35!important;}
#ocs-nfse-rapido [data-ocs="fechar"]:hover{background:#b91c1c!important;}
#ocs-nfse-rapido [data-ocs="corpo"]{padding:18px 22px!important;gap:12px!important;grid-template-columns:repeat(12,minmax(0,1fr))!important;}
#ocs-nfse-rapido label{display:block;font-size:12px;font-weight:600;color:#475569;margin:0;min-width:0;}
#ocs-nfse-rapido input:not([type=checkbox]),#ocs-nfse-rapido select,#ocs-nfse-rapido textarea{display:block;width:100%;min-width:0;min-height:36px;padding:7px 10px!important;margin-top:4px;border:1px solid #cbd5e1;border-radius:8px;font:14px system-ui,sans-serif;color:#172b4d;box-shadow:none;}
#ocs-nfse-rapido input[readonly],#ocs-nfse-rapido textarea[readonly]{background:#e9eef5!important;color:#475569;}
#ocs-nfse-rapido input[aria-invalid=true]{border:2px solid #b91c1c!important;}
#ocs-nfse-rapido input:focus,#ocs-nfse-rapido select:focus,#ocs-nfse-rapido textarea:focus{outline:2px solid #93b4f2;outline-offset:1px;}
#ocs-nfse-rapido button{border:1px solid #cbd5e1;border-radius:8px;background:white;color:#294575;padding:8px 12px;min-height:34px;font:600 13px system-ui,sans-serif;cursor:pointer;}
#ocs-nfse-rapido button:disabled{opacity:.5;cursor:not-allowed;}
#ocs-nfse-rapido [data-ocs="iniciar"]{background:#294b91!important;color:white!important;}
#ocs-nfse-rapido [data-ocs="corpo"]> *{grid-column:span 4;}
#ocs-nfse-rapido [data-ocs="corpo"]>label:has([data-ocs="documento"]){grid-column:span 3;}
#ocs-nfse-rapido [data-ocs="corpo"]>label:has([data-ocs="tomador"]){grid-column:span 9;}
#ocs-nfse-rapido [data-ocs="endCadastro"]{grid-template-columns:repeat(12,minmax(0,1fr))!important;gap:10px!important;background:white;padding:14px;border:1px solid #e2e8f0;border-radius:12px;}
#ocs-nfse-rapido [data-ocs="endCadastro"]>label{grid-column:span 6;}
#ocs-nfse-rapido [data-ocs="endCadastro"]>label:has([data-ocs="cad-CEP"]){grid-column:span 2;}
#ocs-nfse-rapido [data-ocs="endCadastro"]>label:has([data-ocs="cad-Logradouro"]){grid-column:span 8;}
#ocs-nfse-rapido [data-ocs="endCadastro"]>label:has([data-ocs="cad-Numero"]){grid-column:span 2;}
#ocs-nfse-rapido [data-item]{grid-template-columns:repeat(12,minmax(0,1fr));gap:10px!important;background:white;border-radius:12px;padding:14px!important;}
#ocs-nfse-rapido [data-item]>select{grid-column:1/-1;}
#ocs-nfse-rapido [data-item]>label{grid-column:span 8;}
#ocs-nfse-rapido [data-item]>label:has([data-k="q"]),#ocs-nfse-rapido [data-item]>label:has([data-k="unit"]){grid-column:span 2;}
#ocs-nfse-rapido [data-item]>button{grid-column:1/-1;justify-self:end;color:#a32929;}
#ocs-nfse-rapido [data-ocs="preview"]{min-height:85px;resize:vertical;}
#ocs-nfse-rapido [data-ocs="progressoArea"]{padding:10px 22px!important;background:#e8eef9!important;}
#ocs-nfse-rapido progress{height:7px!important;display:block;}
#ocs-nfse-rapido[data-modo="mini"]{border-radius:50%!important;background:#294b91!important;box-shadow:0 5px 20px #142d6655!important;}
#ocs-nfse-rapido [data-ocs="bolinha"]{width:52px;height:52px;border:0;background:#294b91;color:white;border-radius:50%;display:grid;place-items:center;padding:0;font-size:12px;letter-spacing:.3px;}
@media(max-width:650px){#ocs-nfse-rapido [data-ocs="corpo"]{padding:12px!important;}#ocs-nfse-rapido [data-ocs="corpo"]>label,#ocs-nfse-rapido [data-ocs="corpo"]>button{grid-column:1/-1!important;}#ocs-nfse-rapido [data-ocs="endCadastro"]>label{grid-column:span 6!important;}#ocs-nfse-rapido [data-ocs="endCadastro"]>label:has([data-ocs="cad-Logradouro"]){grid-column:1/-1!important;}#ocs-nfse-rapido [data-item]>label{grid-column:1/-1!important;}}
`;
    if(!document.getElementById(css.id))document.head.append(css);
    const bolinha=document.createElement('button');bolinha.type='button';bolinha.dataset.ocs='bolinha';bolinha.textContent='OCS';bolinha.title='Maximizar painel OCS';bolinha.setAttribute('aria-label','Maximizar painel OCS');painel.append(bolinha);
    document.body.appendChild(painel);
    const manterPainel=new MutationObserver(()=>{if(!painel.isConnected&&painel.dataset.ocsDescartado!=='1'&&/\/DPS\/(Pessoas|Servico|Tributacao)/.test(location.pathname)&&!document.getElementById(ID_PAINEL_RAPIDO))document.body.appendChild(painel);});
    manterPainel.observe(document.body,{childList:true,subtree:true});
    const el=k=>painel.querySelector('[data-ocs="'+k+'"]');
    for(const k of ['tomador','documento','municipio'])el(k).value=d[k]||'';
    el('tomador').readOnly=true;el('tomador').style.background='#eee';
    for(const [k,rot] of camposEnderecoOCS){const l=document.createElement('label');l.textContent=rot;const marca=document.createElement('span');marca.dataset.obrigatorio='1';marca.style.color='#b91c1c';marca.textContent=' *';marca.hidden=!enderecoObrigatorioOCS(k);l.append(marca);const c=document.createElement('input');c.dataset.ocs='cad-'+k;c.style.cssText='width:100%;box-sizing:border-box;padding:6px;background:#eee';c.readOnly=true;c.value=d.endCadastro?.[k]||'';l.append(c);el('endCadastro').append(l);}
    function mostrarEndereco(r){for(const [k] of camposEnderecoOCS){const c=el('cad-'+k),portal=campoEnderecoOCS(k);c.value=r.endCadastro?.[k]||'';c.readOnly=!enderecoEditavelOCS(portal);c.style.background=c.readOnly?'#eee':'white';}}
    // Espelha permissões reais do portal, inclusive após atualização assíncrona do CEP.
    let enderecoConsultado=false;
    function destacarEndereco(){
      const ativos=enderecoConsultado||!!d.endCadastro?.CEP;
      const faltam=[];
      for(const [k,rot] of camposEnderecoOCS){
        const c=el('cad-'+k), obrigatorio=enderecoObrigatorioOCS(k);
        c.parentElement.querySelector('[data-obrigatorio]').hidden=!obrigatorio;
        c.setAttribute('aria-required',String(obrigatorio));
        const falta=obrigatorio&&enderecoInvalidoOCS(k,c.value);
        const alerta=ativos&&falta;
        c.setAttribute('aria-invalid',String(alerta));
        c.style.border=alerta?'2px solid #b91c1c':'';
        c.title=alerta?(c.readOnly?'Campo obrigatório pendente no portal':'Preencha '+rot):'';
        if(falta)faltam.push(k);
      }
      return faltam;
    }

    let timerLive, liveBusy=false, livePendente=false, cepPendente=false;
    const digitos=v=>String(v||'').replace(/\D/g,'');
    const iguais=(k,a,b)=>k==='CEP'?digitos(a)===digitos(b):String(a||'').trim()===String(b||'').trim();
    function agendarLive(){clearTimeout(timerLive);timerLive=setTimeout(sincronizarLive,450);}
    async function sincronizarLive(){
      if(!painel.isConnected||fluxoCancelado||fluxoExecutando||consultaOCS||lerFluxo()?.ativo)return;
      if(liveBusy){livePendente=true;return;} liveBusy=true;
      try{const d=obterDadosPainel(), path=location.pathname;
        if(path.includes('/DPS/Pessoas')&&enderecoConsultado){
          const nome=camposTomador().nome;if(enderecoEditavelOCS(nome)&&nome.value!==d.tomador)preencherCampo(nome,d.tomador);
          const cep=campoEnderecoOCS('CEP');
          if(editadosEndereco.has('CEP')&&digitos(d.endCadastro.CEP).length===8&&enderecoEditavelOCS(cep)&&!iguais('CEP',cep.value,d.endCadastro.CEP)){
            cepPendente=true;progressoOCS(20,'Consultando CEP...');
            aplicarEnderecoOCS(cep,digitos(d.endCadastro.CEP));
            const lupa=[...document.querySelectorAll('button,a,input[type=button]')].filter(e=>e.getClientRects().length&&!e.disabled&&!e.closest('#'+ID_PAINEL_RAPIDO)&&/cep/i.test(e.id)&&/pesquis|consult|busc/i.test(e.id));
            if(lupa.length===1)lupa[0].click();
            await esperar(1200);for(let i=0;i<20;i++){if(!painel.isConnected||fluxoCancelado)return; if(!window.jQuery?.active&&campoEnderecoOCS('Logradouro')?.value)break;await esperar(250);}
            if(digitos(el('cad-CEP').value)===digitos(d.endCadastro.CEP)){for(const k of ['Logradouro','Bairro','Municipio']){editadosEndereco.delete(k);el('cad-'+k).value=lerEnderecoOCS()[k];}}
            cepPendente=false;
          }
          for(const [k] of camposEnderecoOCS){if(k==='CEP'||!editadosEndereco.has(k))continue;const c=campoEnderecoOCS(k),v=el('cad-'+k).value;if(enderecoEditavelOCS(c)&&!iguais(k,c.value,v))aplicarEnderecoOCS(c,v);}
          const a=lerEnderecoOCS(),faltam=faltasEnderecoOCS(a);destacarEndereco();
          progressoOCS(faltam.length?25:30,faltam.length?'Endereço: falta '+faltam.join(', '):'Endereço preenchido; confira os dados');
        }else if(path.includes('/DPS/Servico')){
          const m=MUNICIPIOS.find(x=>x.busca===d.municipio);if(m&&!municipioConfirmado(m)&&!selecaoMunicipalEmAndamento){selecaoMunicipalEmAndamento=true;try{if(await selecionarMunicipio(m))await preencherServicoMunicipio(m);}finally{selecaoMunicipalEmAndamento=false;}}
          const c=campoPorNome(['discriminacao','descricao do servico','descricao dos servicos','servicoprestado_descricao'],'textarea,input');if(c&&c.value!==d.descricao)preencherCampo(c,d.descricao);
        }else if(path.includes('/DPS/Tributacao')){
          const c=campoPorNome(['valorservico','valor_servico','valor dos servicos','valor total dos servicos'],'input');if(c&&numeroValor(d.valor)>0)await preencherNumeroSeguro(c,numeroValor(d.valor));
          const radio=(nome,rot)=>[...document.querySelectorAll('input[type=radio]')].find(r=>r.name===nome&&!r.disabled&&r.closest('label')?.getClientRects().length&&normalizar(r.closest('label').textContent).trim()===rot);
          const r=radio('ISSQN.HaRetencao',d.iss?'sim':'nao');if(r&&!r.checked){r.click();await esperar(350);}
          if(d.iss){const t=radio('ISSQN.TipoRetencao','retido pelo tomador');if(t&&!t.checked){t.click();await esperar(350);}const a=document.getElementById('ISSQN_AliquotaInformada');if(enderecoEditavelOCS(a)&&a.getClientRects().length&&numeroValor(d.taxaISS)>0&&numeroValor(d.taxaISS)<=100)await preencherNumeroSeguro(a,numeroValor(d.taxaISS));}
          const sn=document.getElementById('ValorTributos_AliquotaSN');if(numeroValor(d.simples)>0&&numeroValor(d.simples)<=100){await marcarAliquotaSimplesNacional();if(enderecoEditavelOCS(sn)&&sn.getClientRects().length)await preencherNumeroSeguro(sn,numeroValor(d.simples));}
        }
      }catch(e){mensagemFluxo('Sincronização: '+e.message,'erro');}finally{liveBusy=false;cepPendente=false;if(livePendente){livePendente=false;agendarLive();}}
    }
    const editadosEndereco=new Set();
    for(const [k] of camposEnderecoOCS){
      const c=el('cad-'+k);
      c.addEventListener('input',()=>{editadosEndereco.add(k);agendarLive();});
      c.addEventListener('change',()=>{
        const portal=campoEnderecoOCS(k);
        if(enderecoConsultado&&enderecoEditavelOCS(portal)) agendarLive();
      });
    }
    const vigiarEndereco=setInterval(()=>{
      if(!painel.isConnected){clearInterval(vigiarEndereco);return;}
      if(cepPendente||!enderecoConsultado||!location.pathname.includes('/DPS/Pessoas'))return;
      for(const [k] of camposEnderecoOCS){
        const c=el('cad-'+k),portal=campoEnderecoOCS(k);
        c.readOnly=!enderecoEditavelOCS(portal);c.style.background=c.readOnly?'#eee':'white';
        if(portal&&(c.readOnly||(!editadosEndereco.has(k)&&document.activeElement!==c)))c.value=lerEnderecoOCS()[k];
      }
      destacarEndereco();
    },350);
    el('limpar').onclick=()=>{if(loteAtivo())return mensagemFluxo('Cancele a fila antes de limpar o painel.','erro');if(fluxoExecutando||consultaOCS||liveBusy)return;clearTimeout(timerLive);cadastroConfirmado=null; fluxoCancelado=true;sessionStorage.removeItem(CHAVE_FLUXO);sessionStorage.removeItem(CHAVE_PROGRESSO);painel.dataset.ocsDescartado='1';manterPainel.disconnect();painel.remove();criarPainelRapido();};
    const taxas=taxasOCS();el('simples').value=d.mes===mesOCS()?d.simples||'':taxas.simples||'';
    el('iss').checked=!!d.iss;
    el('taxaISS').value=d.mes===mesOCS()?d.taxaISS||'':taxas.iss?.[el('municipio').value]||'';
    function atualizar(){destacarEndereco();const x=obterDadosPainel();el('preview').value=x.descricao;el('total').textContent='Total R$ '+x.valor;el('issbox').style.display=x.iss?'block':'none';}
    function adicionar(i={}){const r=document.createElement('div');r.dataset.item='1';r.style.cssText='border:1px solid #ccd5e5;padding:8px;margin:6px 0;display:grid;gap:5px';r.innerHTML=`<select data-k="tipo"><option value="remocao">Remoção de entulho</option><option value="renovacao">Renovação</option><option value="perdida">Viagem perdida</option><option value="danificada">Caçamba danificada</option><option value="personalizada">Personalizada</option></select><label>Endereço<input data-k="end" style="width:100%"></label><label>Quantidade<input data-k="q" type="number" min="1" style="width:100%"></label><label>Valor unitário R$<input data-k="unit" style="width:100%"></label><label>Descrição livre<textarea data-k="livre" style="width:100%"></textarea></label><button type="button">Excluir item</button>`;
      const k=x=>r.querySelector('[data-k="'+x+'"]');for(const [a,b] of Object.entries({tipo:i.tipo||'remocao',end:i.endereco||'',q:i.quantidade||1,unit:i.unitario||'',livre:i.livre||''}))k(a).value=b;
      const vis=()=>{k('livre').parentElement.hidden=k('tipo').value!=='personalizada';k('end').parentElement.hidden=false;};r.addEventListener('change',vis);r.querySelector('button').onclick=()=>{r.remove();atualizar();agendarLive();};el('itens').appendChild(r);vis();atualizar();}
    painel.addEventListener('input',e=>{atualizar();if(e.target!==el('documento'))agendarLive();});painel.addEventListener('change',e=>{atualizar();if(e.target!==el('documento'))agendarLive();});el('add').onclick=()=>adicionar();
    let timerConsulta;
    el('documento').addEventListener('input',()=>{
      clearTimeout(timerConsulta);delete painel.dataset.importacaoOficial;fluxoCancelado=false;cadastroConfirmado=null;enderecoConsultado=false;editadosEndereco.clear();mostrarEndereco({});for(const [k] of camposEnderecoOCS){el('cad-'+k).readOnly=true;el('cad-'+k).style.background='#eee';}el('tomador').value='';el('tomador').readOnly=true;el('tomador').style.background='#eee';
      const documento=el('documento').value.replace(/\D/g,'');
      if(![11,14].includes(documento.length)||!location.pathname.includes('/DPS/Pessoas'))return;
      timerConsulta=setTimeout(async()=>{
        if(consultaOCS||fluxoExecutando)return;
        el('iniciar').disabled=true;el('documento').readOnly=true;
        progressoOCS(0,'Consultando CPF/CNPJ...');
        mensagemFluxo('Consultando cadastro...');
        consultaOCS=consultarTomador({documento});
        try{const r=await consultaOCS;el('tomador').value=r.nome;el('tomador').readOnly=!r.manual;el('tomador').style.background=r.manual?'white':'#eee';mostrarEndereco(r);enderecoConsultado=true;destacarEndereco();mensagemFluxo(r.manual?'Informe a razão social.':'Cadastro localizado.','ok');if(!r.manual&&!fluxoCancelado){if(camposEnderecoOCS.some(([k])=>enderecoEditavelOCS(campoEnderecoOCS(k))))mensagemFluxo('Cadastro localizado. Confira o endereço e clique em Iniciar preenchimento.','ok');else await avancarCadastroOCS(r);}}
        catch(e){mensagemFluxo(e.message,'erro');}finally{consultaOCS=null;el('iniciar').disabled=false;el('documento').readOnly=false;}
      },500);
    });
    el('municipio').addEventListener('change',()=>{el('taxaISS').value=taxasOCS().iss?.[el('municipio').value]||'';});
    (d.itens?.length?d.itens:[{}]).forEach(adicionar);
    const atualizarCodigo = () => {
      const m = MUNICIPIOS.find(x => x.busca === painel.querySelector('[data-ocs="municipio"]').value);
      painel.querySelector('[data-ocs="codigo"]').textContent = 'Tributação 07.09.01 · Complementar ' + (m?.complementar || '—') + ' · NBS 124033200';
    };
    painel.querySelector('[data-ocs="municipio"]').addEventListener('change', atualizarCodigo);
    atualizarCodigo();
    function modoOCS(m){
      const mini=m==='mini', corpo=el('corpo');
      localStorage.setItem(CHAVE_MODO_OCS,mini?'mini':'full');painel.dataset.modo=mini?'mini':'full';
      el('cabecalho').hidden=mini;el('progressoArea').hidden=mini;el('bolinha').hidden=!mini;
      corpo.hidden=mini;corpo.style.display=mini?'none':'grid';
      for(const k of ['endCadastro','itens','preview','status']){const c=el(k);(k==='preview'?c.parentElement:c).style.gridColumn='1 / -1';}
      Object.assign(painel.style,mini?{top:'auto',left:'auto',right:'18px',bottom:'18px',width:'52px',height:'52px',maxWidth:'52px',maxHeight:'52px'}:{top:'0',left:'0',right:'0',bottom:'0',width:'100%',height:'100%',maxWidth:'100%',maxHeight:'100vh',borderRadius:'0'});
    }
    el('alternar').onclick=()=>modoOCS('mini');el('bolinha').onclick=()=>modoOCS('full');
    el('fechar').onclick=()=>{
      if(!window.confirm('Fechar e suspender o OCS? A página será recarregada e dados ainda não salvos no portal podem ser perdidos. Para reativar, pressione Alt + Shift + O.'))return;
      fluxoCancelado=true;clearTimeout(timerLive);clearTimeout(timerConsulta);
      const atual=lerFluxo();if(atual)salvarFluxo({...atual,ativo:false});
      localStorage.setItem(CHAVE_MODO_OCS,'closed');location.reload();
    };
    modoOCS(lerModoOCS()==='mini'?'mini':'full');renderProgressoOCS();if(f?.dados&&!f.ativo)agendarLive();
    painel.querySelector('[data-ocs="cancelar"]').addEventListener('click', () => {
      fluxoCancelado = true;
      const atual = lerFluxo();
      if (atual) salvarFluxo({ ...atual, ativo: false });
      mensagemFluxo('Automação interrompida. Nenhuma nota foi emitida.','erro');
    });
    painel.querySelector('[data-ocs="iniciar"]').addEventListener('click', () => {
      const dados = obterDadosPainel();
      const q=loteAtivo();if(q&& (q.dono!==donoLote()||painel.dataset.loteId!==q.itens[q.indice].id||dados.documento!==q.itens[q.indice].documento||Math.abs(numeroValor(dados.valor)-numeroValor(q.itens[q.indice].total))>0.005)){mensagemFluxo('Dados não correspondem à fatura atual da fila.','erro');return;}
      const erro = validarDados(dados);
      if (erro) { mensagemFluxo(erro, 'erro'); return; }
      if(fluxoExecutando||liveBusy||consultaOCS){mensagemFluxo('Aguarde a sincronização terminar.');return;}clearTimeout(timerLive);
      if(location.pathname.includes('/DPS/Pessoas')&&enderecoConsultado){
        const faltam=destacarEndereco();
        if(faltam.length){mensagemFluxo('Preencha os campos obrigatórios: '+faltam.map(k=>camposEnderecoOCS.find(x=>x[0]===k)[1]).join(', ')+'.','erro');const c=el('cad-'+faltam[0]);c.scrollIntoView({block:'center'});if(!c.readOnly)c.focus();return;}
      }
      const t=taxasOCS();t.simples=dados.simples;if(dados.iss)t.iss[dados.municipio]=dados.taxaISS;localStorage.setItem('ocs_taxas_351',JSON.stringify(t));
      fluxoCancelado = false;
      if(q){q.estado='processando';salvarLote(q);}
      salvarFluxo({ ativo: true, dados, inicio: Date.now(), etapa: 'iniciada', loteId:painel.dataset.loteId||null });
      progressoOCS(location.pathname.includes('/DPS/Servico')?35:location.pathname.includes('/DPS/Tributacao')?70:0,'Iniciando preenchimento...');
      mensagemFluxo('Dados registrados. Iniciando preenchimento...');
      agendarFluxo();
    });
    let tipoImportacao='fatura';
    const abrirImportacao=tipo=>{if(el('importar').disabled)return;if(loteAtivo()){mensagemFluxo('Finalize ou cancele a fila antes de importar individualmente.','erro');return;}if(!location.pathname.includes('/DPS/Pessoas')||fluxoExecutando||consultaOCS||liveBusy||lerFluxo()?.ativo){mensagemFluxo('Abra uma nova DPS na etapa Pessoas antes de importar.','erro');return;}tipoImportacao=tipo;el('pdf').multiple=tipo==='consolidada';el('pdf').click();};
    el('importar').onclick=()=>abrirImportacao('fatura');
    el('importarPedido').onclick=()=>abrirImportacao('pedido');
    const botaoConsolidar=document.createElement('button');botaoConsolidar.type='button';botaoConsolidar.textContent='Consolidar faturas';botaoConsolidar.style.cssText=el('importar').style.cssText;el('lote').after(botaoConsolidar);
    botaoConsolidar.onclick=()=>abrirImportacao('consolidada');
    el('pdf').onchange=async()=>{
      const arquivos=[...el('pdf').files];el('pdf').value='';if(!arquivos.length)return;const tipo=tipoImportacao;
      el('importar').disabled=true;el('importarPedido').disabled=true;el('iniciar').disabled=true;el('lote').disabled=true;botaoConsolidar.disabled=true;
      try{
        let x;if(tipo==='consolidada'){const faturas=[];for(const [i,file] of arquivos.entries()){progressoOCS(5,`Lendo fatura ${i+1}/${arquivos.length}: ${file.name}`);try{faturas.push(await lerPDFOCS(file,'fatura'));}catch(e){throw Error(file.name+': '+e.message);}}x=consolidarFaturasOCS(faturas);}else{progressoOCS(5,'Lendo documento PDF...');x=await lerPDFOCS(arquivos[0],tipo);}await aplicarImportacao(x);
      }catch(e){pararFluxo('Importação: '+e.message);}finally{el('importar').disabled=false;el('importarPedido').disabled=false;el('iniciar').disabled=false;el('lote').disabled=false;botaoConsolidar.disabled=false;}
    };
    async function aplicarImportacao(x,tributacao=null){
        let resposta=tributacao;
        if(!resposta){
        const dlg=document.createElement('dialog');dlg.style.cssText='border:0;border-radius:14px;padding:24px;max-width:90vw;width:420px;z-index:2147483647;font:14px system-ui';
        dlg.innerHTML='<form method="dialog"><h3>Confirmar tributação</h3><p data-resumo></p><label>Retenção de ISS pelo tomador<select required name="ret"><option value="">Selecione</option><option value="sim">Sim</option><option value="nao">Não</option></select></label><p><label>Alíquota ISS (%) <input required name="iss" inputmode="decimal"></label></p><p><label>Alíquota Simples (%) <input required name="sn" inputmode="decimal"></label></p><button value="ok">Confirmar e preencher</button> <button value="cancel" formnovalidate>Cancelar</button></form>';
        dlg.querySelector('[data-resumo]').textContent=x.id+' · '+x.nome+' · R$ '+x.total;if(x.faturas){const aviso=document.createElement('p');aviso.textContent=x.faturas.length+' faturas em uma única NFS-e. Confirme que ainda não foram faturadas e que possuem competência e tributação compatíveis. '+x.faturas.map(f=>f.id+' (R$ '+f.total+')').join('; ');dlg.querySelector('[data-resumo]').after(aviso);} if(x.tipoDocumento==='pedido'){const aviso=document.createElement('p');aviso.textContent='Confirme que o endereço do comprovante corresponde ao local do serviço e que o pedido pode ser faturado.';dlg.querySelector('[data-resumo]').after(aviso);} if(x.itens.some(i=>i.tipo==='personalizada')){const aviso=document.createElement('p');aviso.textContent='Item personalizado: confirme se o código de serviço 07.09.01 é aplicável antes de continuar. Se não for, cancele e revise a classificação manualmente.';dlg.querySelector('[data-resumo]').after(aviso);}
        const form=dlg.querySelector('form'),t=taxasOCS();form.elements.iss.value=t.iss?.[x.municipio]||'';form.elements.sn.value=t.simples||'';
        document.body.append(dlg);resposta=await new Promise(resolve=>{dlg.addEventListener('close',()=>resolve(dlg.returnValue==='ok'?{iss:form.elements.ret.value==='sim',taxaISS:form.elements.iss.value,simples:form.elements.sn.value}:null),{once:true});dlg.showModal();});dlg.remove();}
        if(!resposta)return false;
        if(![resposta.taxaISS,resposta.simples].every(v=>/^\d{1,2}(?:[,.]\d{1,2})?$/.test(v)&&numeroValor(v)>0&&numeroValor(v)<=100))throw Error('Alíquotas inválidas.');
        fluxoCancelado=false;cadastroConfirmado=null;enderecoConsultado=false;editadosEndereco.clear();
        el('documento').value=x.documento;el('municipio').value=x.municipio;atualizarCodigo();el('itens').replaceChildren();x.itens.forEach(adicionar);el('iss').checked=resposta.iss;el('taxaISS').value=resposta.taxaISS;el('simples').value=resposta.simples;
        consultaOCS=consultarTomador(x);let r;try{r=await consultaOCS;}finally{consultaOCS=null;}
        if(fluxoCancelado)return;el('tomador').value=r.nome||x.nome;el('tomador').readOnly=!r.manual;mostrarEndereco(r);enderecoConsultado=true;
        // O cadastro oficial tem prioridade; nunca substituir endereço existente pela fatura.
        const oficial=lerEnderecoOCS();
        const localizado=['CEP','Logradouro','Numero','Bairro','Complemento'].some(k=>String(oficial[k]||'').trim());
        if(!localizado){
          if(!x.endCadastro.CEP)throw Error('Cadastro oficial sem endereço. Informe o CEP e endereço cadastral no painel antes de iniciar.');
          const cep=campoEnderecoOCS('CEP');
          if(!enderecoEditavelOCS(cep))throw Error('Endereço não localizado e CEP bloqueado pelo portal.');
          el('cad-CEP').value=x.endCadastro.CEP;editadosEndereco.add('CEP');await sincronizarLive();
          if(digitos(lerEnderecoOCS().CEP)!==digitos(x.endCadastro.CEP))throw Error('CEP da fatura não confirmado.');
          for(const k of ['Logradouro','Numero']){const c=campoEnderecoOCS(k);if(!lerEnderecoOCS()[k]&&enderecoEditavelOCS(c)){el('cad-'+k).value=x.endCadastro[k];editadosEndereco.add(k);}}
          await sincronizarLive();
        }
        editadosEndereco.clear();mostrarEndereco({endCadastro:lerEnderecoOCS()});atualizar();
        if(faltasEnderecoOCS(lerEnderecoOCS()).length)throw Error('Endereço obrigatório incompleto. Confira os dados do portal sem substituir os campos existentes.');
        mensagemFluxo(localizado?'Endereço oficial preservado.':'Endereço preenchido a partir da fatura.','ok');
        painel.dataset.importacaoOficial='1';el('iniciar').disabled=false;el('iniciar').click();return !!lerFluxo()?.ativo;
    }
    let loteBusy=false;
    function renderFila(){
      const q=lerLote(), a=el('fila');a.replaceChildren();a.hidden=!q;if(!q)return;
      const titulo=document.createElement('strong');titulo.textContent=q.indice>=q.itens.length?'Emissão em lote concluída!':`Fila: ${q.indice} de ${q.itens.length} emitidas`;a.append(titulo);
      const lista=document.createElement('div');lista.style.cssText='max-height:140px;overflow:auto;margin:6px 0';
      q.itens.forEach((x,i)=>{const r=document.createElement('div');r.textContent=(i<q.indice?'Emitida':i===q.indice?'Atual':'Pendente')+' · '+x.id+' · '+x.nome+' · R$ '+x.total;lista.append(r);});a.append(lista);
      const botao=(txt,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=txt;b.onclick=fn;a.append(b);};
      if(q.indice<q.itens.length){
        if(q.estado==='processando'&&location.pathname.includes('/DPS/Pessoas'))botao('Confirmar nota já emitida',()=>{
          const atual=loteAtivo();if(!atual||atual.dono!==donoLote()||atual.estado!=='processando'||atual.itens[atual.indice].id!==q.itens[q.indice].id||loteBusy||fluxoExecutando||consultaOCS||liveBusy||lerFluxo()?.ativo)return;
          if(camposTomador().doc?.value.trim())return mensagemFluxo('Abra uma nova DPS vazia.','erro');
          if(!confirm('Confira a nota no portal. Confirma que a fatura '+atual.itens[atual.indice].id+' (R$ '+atual.itens[atual.indice].total+') já foi emitida? Esta ação avança a fila sem emitir novamente.'))return;
          concluirItemLote(atual);delete painel.dataset.loteId;renderFila();carregarFila();
        });
        botao('Retomar fila',()=>{if(loteBusy||fluxoExecutando||consultaOCS||liveBusy||lerFluxo()?.ativo)return;if(!location.pathname.includes('/DPS/Pessoas'))return mensagemFluxo('Retome na etapa Pessoas.','erro');if(q.estado==='processando')return mensagemFluxo('Nota em processamento. Confira o portal antes de cancelar ou continuar manualmente.','erro');if(q.dono!==donoLote()&&!confirm('Retomar fila nesta aba? Feche a aba anterior para evitar duplicidade.'))return;q.dono=donoLote();q.estado='aguardando';salvarLote(q);carregarFila();});
      }
      botao(q.indice>=q.itens.length?'Limpar resumo':'Cancelar fila',()=>{if(loteBusy||fluxoExecutando||consultaOCS||lerFluxo()?.ativo)return;if(confirm('Remover a fila local? Notas já emitidas não serão canceladas.')){localStorage.removeItem(CHAVE_LOTE);delete painel.dataset.loteId;renderFila();}});
    }
    async function carregarFila(){
      const q=loteAtivo();if(!q||q.dono!==donoLote()||q.estado!=='aguardando'||loteBusy||!location.pathname.includes('/DPS/Pessoas')||lerFluxo()?.ativo)return;
      if(camposTomador().doc?.value.replace(/\D/g,'') && camposTomador().doc.value.replace(/\D/g,'')!==q.itens[q.indice].documento)return mensagemFluxo('Abra uma DPS vazia antes de retomar a fila.','erro');
      loteBusy=true;el('lote').disabled=el('importar').disabled=el('importarPedido').disabled=el('iniciar').disabled=true;
      try{const x=q.itens[q.indice];q.estado='processando';salvarLote(q);painel.dataset.loteId=x.id;renderFila();const ok=await aplicarImportacao(x,(q.tributacao?.modo==='unica'||(q.indice===0&&q.tributacao?.modo==='individual'&&q.tributacao.primeiraConfirmada===true))&&q.tributacao.mes===mesOCS()&&!x.itens.some(i=>i.tipo==='personalizada')?q.tributacao.dados:null);if(!ok){q.estado='pausado';salvarLote(q);mensagemFluxo('Fila pausada. Retome para confirmar a tributação.');}}
      catch(e){q.estado='pausado';salvarLote(q);pararFluxo('Fila: '+e.message);}
      finally{loteBusy=false;el('lote').disabled=el('importar').disabled=el('importarPedido').disabled=el('iniciar').disabled=false;renderFila();}
    }
    async function configurarTributacaoLote(itens){
      const dlg=document.createElement('dialog');dlg.style.cssText='border:0;border-radius:14px;padding:24px;width:440px;max-width:90vw;font:14px system-ui';
      dlg.innerHTML=`<form method="dialog"><h3>Tributação da emissão em lote</h3><p>${itens.length} faturas selecionadas</p><p><label><input type="radio" name="modo" value="individual" checked> Confirmar individualmente cada nota</label></p><p><label><input type="radio" name="modo" value="unica"> Usar a mesma tributação para todas</label></p><fieldset><p data-orientacao></p><p data-primeira></p><label>Retenção ISS <select name="ret"><option value="">Selecione</option><option value="sim">Sim</option><option value="nao">Não</option></select></label><p><label>Alíquota ISS (%) <input name="iss" inputmode="decimal"></label></p><p><label>Alíquota Simples (%) <input name="sn" inputmode="decimal"></label></p></fieldset><p>Itens personalizados exigem confirmação individual do código de serviço.</p><p data-erro style="color:#b91c1c"></p><button value="ok">Iniciar emissão em lote</button> <button value="cancel" formnovalidate>Cancelar</button></form>`;
      const form=dlg.querySelector('form'), campos=form.querySelector('fieldset'),t=taxasOCS();
      form.elements.iss.value=t.iss?.[itens[0].municipio]||'';form.elements.sn.value=t.simples||'';
      const atualizarModo=()=>{const unica=form.elements.modo.value==='unica';campos.querySelector('[data-orientacao]').textContent=unica?'Confirme que a retenção e as alíquotas são aplicáveis a todas as faturas, inclusive em municípios diferentes.':'Confirme a tributação da primeira fatura. As próximas serão confirmadas individualmente.';campos.querySelector('[data-primeira]').textContent=unica?'':itens[0].id+' · '+itens[0].nome+' · R$ '+itens[0].total;};form.addEventListener('change',atualizarModo);atualizarModo();
      form.addEventListener('submit',e=>{if(e.submitter?.value==='cancel')return;const vals=[form.elements.iss.value,form.elements.sn.value];if(!form.elements.ret.value||!vals.every(v=>/^\d{1,2}(?:[,.]\d{1,2})?$/.test(v)&&numeroValor(v)>0&&numeroValor(v)<=100)){e.preventDefault();dlg.querySelector('[data-erro]').textContent='Selecione a retenção e informe alíquotas válidas.';}});
      document.body.append(dlg);const resposta=await new Promise(resolve=>{dlg.addEventListener('close',()=>resolve(dlg.returnValue!=='ok'?null:{modo:form.elements.modo.value,primeiraConfirmada:true,mes:mesOCS(),dados:{iss:form.elements.ret.value==='sim',taxaISS:form.elements.iss.value,simples:form.elements.sn.value}}),{once:true});dlg.showModal();});dlg.remove();return resposta;
    }
    const entradaLote=document.createElement('input');entradaLote.type='file';entradaLote.multiple=true;entradaLote.accept='.pdf,application/pdf';entradaLote.hidden=true;painel.append(entradaLote);
    el('lote').onclick=()=>{if(loteBusy||loteAtivo()||fluxoExecutando||consultaOCS||liveBusy||lerFluxo()?.ativo||!location.pathname.includes('/DPS/Pessoas'))return mensagemFluxo('Abra uma nova emissão sem fila ativa.','erro');entradaLote.click();};
    entradaLote.onchange=async()=>{const arquivos=[...entradaLote.files];entradaLote.value='';if(!arquivos.length)return;loteBusy=true;el('lote').disabled=el('importar').disabled=el('importarPedido').disabled=el('iniciar').disabled=true;
      try{const itens=[],ids=new Set();for(const [i,arq] of arquivos.entries()){progressoOCS(5,`Lendo fatura ${i+1}/${arquivos.length}: ${arq.name}`);let x;try{x=await lerPDFOCS(arq,'fatura');}catch(e){throw Error(arq.name+': '+e.message);}if(ids.has(x.id))throw Error('Fatura duplicada: '+x.id);ids.add(x.id);itens.push(x);}const tributacao=await configurarTributacaoLote(itens);if(!tributacao)return;salvarLote({dono:donoLote(),itens,indice:0,estado:'aguardando',chaves:[],tributacao});}
      catch(e){mensagemFluxo('Lote não iniciado: '+e.message,'erro');return;}
      finally{loteBusy=false;el('lote').disabled=el('importar').disabled=el('importarPedido').disabled=el('iniciar').disabled=false;renderFila();}
      carregarFila();};
    if(f?.loteId)painel.dataset.loteId=f.loteId;
    renderFila();if(loteAtivo()?.estado==='aguardando')setTimeout(carregarFila,1000);

    if (f?.erro) mensagemFluxo(f.erro, 'erro');
    else if (f?.etapa === 'revisao') mensagemFluxo('Revisão final: confira os dados antes de emitir.', 'ok');
  }
  let consultaOCS=null;
  let cadastroConfirmado=null;
  const camposEnderecoOCS=[['CEP','CEP'],['Logradouro','Logradouro'],['Numero','Número'],['Complemento','Complemento (opcional)'],['Bairro','Bairro'],['Municipio','Município / UF']];
  function campoEnderecoOCS(k){
    const prefix='Tomador_EnderecoNacional_';
    const candidatos=[...document.querySelectorAll('input,select,textarea')].filter(e=>e.id.startsWith(prefix)&&e.getClientRects().length);
    const exato=candidatos.find(e=>normalizar(e.id)===normalizar(prefix+k));if(exato)return exato;
    if(k==='Municipio'){const nomes=candidatos.filter(e=>/municipio/i.test(e.id)&&/nome|descricao|texto/i.test(e.id));if(nomes.length===1)return nomes[0];}
    const rot=camposEnderecoOCS.find(x=>x[0]===k)?.[1];
    const encontrados=candidatos.filter(e=>[...e.labels||[]].some(l=>normalizar(l.textContent).replace(/\*/g,'').trim()===normalizar(k==='Municipio'?'Município':k==='Complemento'?'Complemento':rot)));
    return encontrados.length===1?encontrados[0]:null;
  }
  function enderecoObrigatorioOCS(k){
    if(k==='Complemento')return false;
    if(['CEP','Logradouro','Numero','Bairro'].includes(k))return true;
    const c=campoEnderecoOCS(k);
    return !!c&&(c.required||c.getAttribute('aria-required')==='true'||c.hasAttribute('data-val-required')||[...(c.labels||[])].some(l=>l.textContent.includes('*')));
  }
  function enderecoInvalidoOCS(k,v){return k==='CEP'?!/^\d{8}$/.test(String(v||'').replace(/\D/g,'')):!String(v||'').trim();}
  function faltasEnderecoOCS(a){return camposEnderecoOCS.map(([k])=>k).filter(k=>enderecoObrigatorioOCS(k)&&enderecoInvalidoOCS(k,a[k]));}
  function enderecoEditavelOCS(c){return !!c&&!c.disabled&&!c.readOnly&&!c.matches(':disabled')&&c.getAttribute('aria-disabled')!=='true';}
  function aplicarEnderecoOCS(c,v){
    if(!enderecoEditavelOCS(c))return false;
    if(c.tagName==='SELECT'){
      const op=[...c.options].filter(o=>!o.disabled&&(o.value===v||normalizar(o.textContent)===normalizar(v)));
      if(op.length!==1)return false;
      c.value=op[0].value;c.dispatchEvent(new Event('change',{bubbles:true}));return true;
    }
    return preencherCampo(c,v);
  }
  function lerEnderecoOCS(){return Object.fromEntries(camposEnderecoOCS.map(([k])=>{const e=campoEnderecoOCS(k);return [k,(e?.tagName==='SELECT'?e.selectedOptions?.[0]?.textContent:e?.value)?.trim()||''];}));}
  let falhaSimplesOCS=false;
  function fecharAvisoOCS(){for(const caixa of document.querySelectorAll('.jconfirm-box')){if(!caixa.getClientRects().length||!normalizar(caixa.innerText).includes('nao foi possivel recuperar as informacoes do contribuinte no simples nacional'))continue;const b=[...caixa.querySelectorAll('.jconfirm-buttons button.btn-blue')].find(e=>normalizar(e.textContent)==='fechar');if(b){falhaSimplesOCS=true;b.click();mensagemFluxo('Falha na consulta ao Simples Nacional. Confira os dados tributários antes de avançar.','erro');}}}
  setInterval(fecharAvisoOCS,350);
  async function avancarCadastroOCS(r){
    if(loteAtivo())return;
    await prepararPessoasOCS();
    if(fluxoCancelado||!location.pathname.includes('/DPS/Pessoas'))return;
    // A falha anterior não é permanente: verificar o estado atual do regime.
    selecionarRegime();
    const regimeOk=[...document.querySelectorAll('select')].some(e=>normalizar(e.selectedOptions?.[0]?.textContent||'')===normalizar(REGIME));
    if(!regimeOk){mensagemFluxo('Cadastro localizado. Regime do Simples Nacional não confirmado pelo portal. Confira antes de avançar.','erro');return;}
    const a=lerEnderecoOCS();const faltam=faltasEnderecoOCS(a);
    // O município cadastral pode ser exibido em controle não identificado.
    // O próprio portal valida o município ao avançar; não exigir município do serviço aqui.
    if(!r.nome)faltam.unshift('Razão social');
    if(faltam.length){mensagemFluxo('Confira os campos obrigatórios: '+faltam.join(', ')+'. Complemento é opcional.','erro');return;}
    const dados=obterDadosPainel();if(dados.documento!==r.documento||camposTomador().doc?.value.replace(/\D/g,'')!==r.documento)return;
    const botao=proximoSeguro();if(!botao){mensagemFluxo('Botão Avançar indisponível. Confira o portal.','erro');return;}
    if(document.querySelector('.jconfirm-box')?.getClientRects().length){mensagemFluxo('Aguarde ou confira a mensagem do portal.','erro');return;}
    salvarFluxo({ativo:false,dados,inicio:Date.now(),etapa:'/DPS/Servico'});
    mensagemFluxo('Cadastro confirmado. Avançando para Serviço...','ok');botao.click();
    await esperar(2500);
    if(location.pathname.includes('/DPS/Pessoas'))mensagemFluxo('O portal ainda não avançou. Confira as validações exibidas.','erro');
  }
  function camposTomador(){
    return {doc:document.getElementById('Tomador_Inscricao'),nome:document.getElementById('Tomador_Nome'),lupa:document.getElementById('btn_Tomador_Inscricao_pesquisar')};
  }
  function erroSimplesOCS(){
    return normalizar(document.body.innerText).includes('nao foi possivel recuperar as informacoes do contribuinte no simples nacional');
  }
  let preparoPessoasOCS=null;
  function prepararPessoasOCS(){
    if(preparoPessoasOCS)return preparoPessoasOCS;
    preparoPessoasOCS=(async()=>{
      marcarIBSCBS();
      for(let i=0;i<80;i++){
        const c=[...document.querySelectorAll('input')].find(e=>/competencia/i.test(e.id+' '+e.name));
        if(c&&!c.disabled&&!c.readOnly){if(!c.value)preencherCompetencia();if(c.value)break;}
        await esperar(250);
      }
      const rotulo=r=>normalizar([...r.labels||[]].map(l=>l.textContent).join(' ')||r.closest('label')?.textContent||'').trim();
      for(let i=0;i<100;i++){
        const radios=[...document.querySelectorAll('input[type="radio"]')].filter(r=>!r.closest('#'+ID_PAINEL_RAPIDO)&&!r.disabled);
        const prestador=radios.find(r=>/^prestador\s*\/\s*fornecedor$/.test(rotulo(r)));
        if(prestador&&!prestador.checked){prestador.click();await esperar(500);continue;}
        const doc=camposTomador().doc;
        if(doc&&!doc.disabled&&!doc.readOnly&&doc.getClientRects().length&&!window.jQuery?.active){
          if(falhaSimplesOCS||erroSimplesOCS()){mensagemFluxo('Portal não conseguiu consultar o Simples Nacional. Confira antes de avançar.','erro');return false;}
          selecionarRegime();return true;
        }
        await esperar(250);
      }
      mensagemFluxo('Portal não liberou os campos do tomador. Confira competência e Prestador/Fornecedor.','erro');return false;
    })().finally(()=>{preparoPessoasOCS=null;});
    return preparoPessoasOCS;
  }
  async function liberarEnderecoOCS(){
    for(let i=0;i<32;i++){
      if(fluxoCancelado)return false;
      const c=document.getElementById('Tomador_InformarEndereco');
      if(c&&!c.checked&&!c.disabled&&!c.readOnly&&c.closest('label')?.getClientRects().length){c.click();await esperar(250);}
      if(campoEnderecoOCS('CEP'))return true;
      await esperar(250);
    }return false;
  }
  async function consultarTomador(d){
    if (!/^(?:\d{11}|\d{14})$/.test(d?.documento || '')) throw Error('Informe CPF/CNPJ completo antes da consulta.');
    if (!location.pathname.includes('/DPS/Pessoas')) throw Error('Consulta disponível na etapa Pessoas.');
    if(!await prepararPessoasOCS())throw Error('Portal não inicializado. Confira competência e Prestador/Fornecedor.');
    let c;for(let i=0;i<80;i++){const x=camposTomador();if(x.brasil&&!x.brasil.checked){x.brasil.click();await esperar(300);continue;}if(x.doc&&!x.doc.disabled&&!x.doc.readOnly&&x.doc.getClientRects().length){c=x.doc;break;}await esperar(250);}
    if(!c)throw Error('CPF/CNPJ do tomador não localizado.');
    const anterior=c.value.replace(/\D/g,'');
    const nomeAnterior=camposTomador().nome?.value.trim()||'';
    if(cadastroConfirmado?.documento===d.documento&&anterior===d.documento&&nomeAnterior===cadastroConfirmado.nome)return cadastroConfirmado;
    cadastroConfirmado=null;
    if(anterior!==d.documento){c.focus();preencherCampo(c,d.documento);}
    if(c.value.replace(/\D/g,'')!==d.documento)throw Error('Documento não confirmado.');
    const lupa=camposTomador().lupa;
    if(!lupa||lupa.disabled||!lupa.getClientRects().length)throw Error('Lupa de consulta indisponível.');
    lupa.click();
    for(let i=0;i<60;i++){await esperar(250);const x=camposTomador();if(x.doc?.value.replace(/\D/g,'')!==d.documento)continue;const nome=x.nome?.value.trim();if(nome&&(anterior===d.documento||nome!==nomeAnterior)&&(x.nome.disabled||x.nome.readOnly)){{progressoOCS(15,'Cadastro localizado; liberando endereço...');await liberarEnderecoOCS();for(let j=0;j<20;j++){await esperar(250);if(j>=3&&campoEnderecoOCS('CEP')&&!window.jQuery?.active)break;}if(window.jQuery?.active)throw Error('Consulta cadastral ainda em andamento.');if(camposTomador().doc?.value.replace(/\D/g,'')!==d.documento)throw Error('Documento alterado durante consulta.');progressoOCS(25,'Cadastro consultado; confira o endereço');return cadastroConfirmado={documento:d.documento,nome,manual:false,endCadastro:lerEnderecoOCS()};}}}
    const x=camposTomador();if(x.nome&&!x.nome.disabled&&!x.nome.readOnly&&!x.nome.value.trim()&&x.doc?.value.replace(/\D/g,'')===d.documento&&/nao (foi )?(localizado|encontrado)|cadastro nao encontrado/.test(normalizar(document.body.innerText))){await liberarEnderecoOCS();return {nome:'',manual:true,endCadastro:lerEnderecoOCS()};}
    throw Error('Consulta cadastral não confirmada. Confira o retorno da lupa no portal.');
  }
  async function preencherPessoasPainel(d){
    const r=await (consultaOCS||consultarTomador(d));
    if(r.manual){const n=camposTomador().nome;if(!d.tomador||!preencherCampo(n,d.tomador)){pararFluxo('Informe a razão social no painel.');return false;}}
    await liberarEnderecoOCS();
    for(const [k] of camposEnderecoOCS){const c=campoEnderecoOCS(k),v=d.endCadastro?.[k];if(!d.preservarEnderecoPortal&&enderecoEditavelOCS(c)&&v!==undefined&&(k==='CEP'?String(v).replace(/\D/g,'')!==lerEnderecoOCS()[k].replace(/\D/g,''):v!==lerEnderecoOCS()[k])){aplicarEnderecoOCS(c,v);if(k==='CEP')await esperar(1200);}}
    const a=lerEnderecoOCS();if(faltasEnderecoOCS(a).length){pararFluxo('Confira os campos obrigatórios do endereço: '+faltasEnderecoOCS(a).join(', ')+'.');return false;}
    if(!await prepararPessoasOCS()||falhaSimplesOCS||erroSimplesOCS()){pararFluxo('Confira a consulta do Simples Nacional antes de avançar.');return false;} return true;
  }
  async function preencherServicoPainel(d) {
    const m = MUNICIPIOS.find(x => x.busca === d.municipio);
    if (!m) { pararFluxo('Município não reconhecido.'); return false; }
    if (!await selecionarMunicipio(m)) { pararFluxo('Município não confirmado no portal.'); return false; }
    progressoOCS(45,'Município confirmado; carregando tributação...');
    await preencherServicoMunicipio(m, mensagemFluxo);
    // Valida independentemente do retorno da rotina existente.
    const tributacaoOk = identificarCodigo(textoTributacao(localizarTributacao()));
    const complemento = document.getElementById('ServicoPrestado_CodigoComplementarMunicipal');
    const complementoOk = !!complemento?.value && correspondeComplementar(complemento.selectedOptions?.[0]?.textContent, m.complementar);
    if (!tributacaoOk || !complementoOk) {
      pararFluxo('Código nacional ou complementar não confirmado. Confira a tela Serviço.'); return false;
    }
    const campoDescricao = campoPorNome(['discriminacao','descricao do servico','descricao dos servicos','descricao do serviço','servicoprestado_descricao'], 'textarea,input');
    if (!campoDescricao) { pararFluxo('Descrição do serviço não localizada. Preencha no portal e avance manualmente.'); return false; }
    const descricaoCompleta = d.descricao;
    if (!preencherCampo(campoDescricao, descricaoCompleta)) { pararFluxo('Descrição não confirmada.'); return false; }
    const nbsOk = NBSConfirmado(localizarNBS());
    if (!nbsOk) { pararFluxo('NBS não confirmado. Confira o campo antes de avançar.'); return false; }
    marcarNaoISSQN(true);
    progressoOCS(70,'Serviço confirmado; avançando para valores');
    mensagemFluxo('Etapa Serviço preenchida. Verificando avanço...');
    return true;
  }
  async function preencherValoresPainel(d) {
    const valor = numeroValor(d.valor);
    let campo = null;
    for (let i = 0; i < 20; i++) {
      campo = campoPorNome(['valorservico','valor_servico','valor dos servicos','valor dos serviços','valor total dos servicos','valor total dos serviços'], 'input');
      if (campo) break;
      await esperar(250);
    }
    if (!campo) { pararFluxo('Campo de valor do serviço não identificado. Preencha manualmente e revise.'); return false; }
    const formatado = formatarMoedaCampo(campo, valor);
    await preencherNumeroSeguro(campo, valor);
    await esperar(300);
    if (!Number.isFinite(numeroValor(campo.value)) || Math.abs(numeroValor(campo.value) - valor) > 0.005) {
      pararFluxo('O valor total não foi confirmado pelo portal.'); return false;
    }
    progressoOCS(80,'Valor confirmado; preenchendo tributos e alíquotas');
    const situacao = await preencherSituacaoPISCOFINS();
    const retencao = await preencherRetencaoPISCOFINS();
    const aliquota = await marcarAliquotaSimplesNacional();
    if (!situacao || !retencao || !aliquota) {
      pararFluxo('Há campos tributários pendentes na etapa Valores. Revise manualmente.'); return false;
    }
    if(d.mes!==mesOCS()){pararFluxo('Novo mês: confirme as alíquotas.');return false;}
    const vis=e=>e.getClientRects().length&&!e.closest('#'+ID_PAINEL_RAPIDO);
    const rot=e=>normalizar(e.closest('label')?.textContent||[...e.labels||[]].map(l=>l.textContent).join(' ')).replace(/\s+/g,' ').trim();
    function radioISS(id,nome,opcao){
      const rs=[...document.querySelectorAll('input[type="radio"]')].filter(r=>!r.closest('#'+ID_PAINEL_RAPIDO)&&(r.id===id||r.name===nome));
      const alvos=rs.filter(r=>{const l=r.closest('label');return l&&vis(l)&&rot(r)===opcao;});
      return alvos.length===1?alvos[0]:null;
    }
    async function escolher(fn){
      for(let i=0;i<32;i++){
        if(fluxoCancelado)return false;
        const r=fn();
        if(r&&!r.disabled){
          if(!r.checked)r.click();
          await esperar(350);
          const atual=fn();if(atual?.checked&&!atual.disabled)return true;
        }else await esperar(250);
      }return false;
    }
    async function taxa(termos,valor,id){
      for(let i=0;i<32;i++){
        if(fluxoCancelado)return false;
        const c=id?document.getElementById(id):campoPorNome(termos,'input');
        if(c&&vis(c)&&!c.disabled&&!c.readOnly)return await preencherNumeroSeguro(c,numeroValor(valor));
        await esperar(250);
      }return false;
    }
    const alvoRetencao=()=>radioISS('ISSQN_HaRetencao','ISSQN.HaRetencao',d.iss?'sim':'nao');
    const alvoTomador=()=>radioISS('ISSQN_TipoRetencao','ISSQN.TipoRetencao','retido pelo tomador');
    if(!await escolher(alvoRetencao)){pararFluxo('Retenção ISS não confirmada.');return false;}
    if(d.iss){
      if(!await escolher(alvoTomador)){pararFluxo('Retido pelo Tomador não confirmado.');return false;}
      if(!await taxa([],d.taxaISS,'ISSQN_AliquotaInformada')){pararFluxo('Alíquota ISS não confirmada.');return false;}
    }
    const campoSN=()=>document.querySelector('input#ValorTributos_AliquotaSN, input[name="ValorTributos.AliquotaSN"]');
    const valorSN=numeroValor(d.simples);
    const confirmarSN=()=>{const c=campoSN();return !!c&&vis(c)&&!c.disabled&&Number.isFinite(valorSN)&&Math.abs(numeroValor(c.value)-valorSN)<0.005;};
    let snOk=false;
    for(let i=0;i<20&&!fluxoCancelado;i++){
      const c=campoSN();
      if(c&&vis(c)&&!c.disabled&&!c.readOnly){
        await preencherNumeroSeguro(c,valorSN);
        await esperar(350);
        if(confirmarSN()){snOk=true;break;}
      }else await esperar(250);
    }
    if(!snOk||!localizarRadioAliquotaSimples()?.checked){pararFluxo('Alíquota do Simples não confirmada.');return false;}
    if(!alvoRetencao()?.checked||(d.iss&&(!alvoTomador()?.checked||Math.abs(numeroValor(document.getElementById('ISSQN_AliquotaInformada')?.value)-numeroValor(d.taxaISS))>=0.005||!Number.isFinite(numeroValor(document.getElementById('ISSQN_AliquotaInformada')?.value))))){pararFluxo('Retenção ou alíquota ISS alterada pelo portal. Confira antes de avançar.');return false;}
    if(fluxoCancelado)return false;
    if(!confirmarSN()||!localizarRadioAliquotaSimples()?.checked){pararFluxo('Alíquota do Simples alterada pelo portal.');return false;}
    salvarFluxo({...lerFluxo(),ativo:false,etapa:'revisao'});
    const botao=proximoSeguro();if(!botao){pararFluxo('Botão Avançar não identificado. Revise e avance manualmente.');return false;}
    progressoOCS(95,'Valores confirmados; aguardando revisão final');
    mensagemFluxo('Valores confirmados. Avançando para revisão final, sem emitir.','ok');botao.click();
    return true;
  }
  async function executarFluxo() {
    if (fluxoExecutando || fluxoCancelado) return;
    const f = lerFluxo();
    if (!f?.ativo) return;
    if (Date.now() - f.inicio > 20 * 60 * 1000) { pararFluxo('Fluxo expirou após 20 minutos. Reinicie pelo painel.'); return; }
    fluxoExecutando = true;
    try {
      const caminho = location.pathname;
      if (caminho.includes('/DPS/Pessoas')) {
        if (await preencherPessoasPainel(f.dados) && !fluxoCancelado) {progressoOCS(35,'Pessoas preenchida; avançando para Serviço');await avancarEtapa('/DPS/Servico');}
      } else if (caminho.includes('/DPS/Servico')) {
        if (await preencherServicoPainel(f.dados) && !fluxoCancelado) await avancarEtapa('/DPS/Tributacao');
      } else if (caminho.includes('/DPS/Tributacao')) {
        await preencherValoresPainel(f.dados);
      } else {
        pararFluxo('Abra a etapa Pessoas de uma nova DPS antes de iniciar o preenchimento.');
      }
    } catch (erro) {
      console.error('[NFS-e OCS] Erro no fluxo:', erro);
      pararFluxo('Erro no preenchimento: ' + (erro.message || 'consulte o console'));
    } finally { fluxoExecutando = false; }
  }
  function agendarFluxo() {
    if (fluxoAgendado) return;
    fluxoAgendado = true;
    setTimeout(() => { fluxoAgendado = false; executarFluxo(); }, 1200);
  }
  function iniciarPainelRapido() {
    if (!/\/DPS\/(Pessoas|Servico|Tributacao)/.test(location.pathname)) return;
    criarPainelRapido();
    if (lerFluxo()?.ativo) agendarFluxo();
  }

  // =====================================
  // INICIALIZAÇÃO
  // =====================================

  async function iniciar() {
    const caminho = window.location.pathname;

    if (caminho.includes('/DPS/Pessoas')) {
      await prepararPessoasOCS();
      return;
    }

    if (caminho.includes('/DPS/Servico')) {
      if (lerFluxo()?.ativo) return; // O fluxo rápido coordena esta etapa.
      criarBotoesMunicipios();
      marcarNaoISSQN(true);
      observarISSQN();

      await esperar(800);
      // Sem município escolhido, não dispara a cadeia dependente.
      // Se já houver município confirmado (ex.: retorno do navegador), recupera os campos.
      const atual = MUNICIPIOS.find(m => municipioConfirmado(m));
      if (atual && !selecaoMunicipalEmAndamento) {
        selecaoMunicipalEmAndamento = true;
        try { await preencherServicoMunicipio(atual); }
        finally { selecaoMunicipalEmAndamento = false; }
      } else {
        await preencherNBS();
        marcarNaoISSQN(true);
      }
    }

    if (caminho.includes('/DPS/Tributacao')) {
      if (lerFluxo()?.ativo) return; // Evita preenchimentos concorrentes.
      await preencherSituacaoPISCOFINS();
      await esperar(350);
      await preencherRetencaoPISCOFINS();
      await marcarAliquotaSimplesNacional();
    }

    if (ehPaginaSucessoNFSe()) {
      atualizarPainelSucesso();
      observarPaginaSucesso();
    }
  }

  setTimeout(iniciar, 1500);
  iniciarPainelRapido();
  // Compatível também com navegação interna sem recarga completa.
  let ultimoCaminhoOCS = location.pathname;
  setInterval(() => {
    if (location.pathname !== ultimoCaminhoOCS) {
      ultimoCaminhoOCS = location.pathname;
      if(!/\/DPS\/(Pessoas|Servico|Tributacao)/.test(location.pathname)){const p=document.getElementById(ID_PAINEL_RAPIDO);if(p){p.dataset.ocsDescartado='1';p.remove();}}else iniciarPainelRapido();
    }
  }, 700);
})();