/**
 * Gerenciador de Comprovantes — backend em Google Apps Script
 *
 * - doPost: recebe o comprovante enviado pelo Atalho do iPhone,
 *           salva o arquivo no Google Drive (pasta Comprovantes/AAAA/MM)
 *           e registra uma linha na planilha.
 * - doGet:  abre a página de busca (Busca.html), protegida pelo token.
 *
 * Antes de publicar, troque o TOKEN abaixo por uma senha longa só sua.
 */

const CONFIG = {
  TOKEN: 'TROQUE-POR-UMA-SENHA-LONGA',
  SHEET_NAME: 'Comprovantes',
  ROOT_FOLDER_NAME: 'Comprovantes',
  MAX_RESULTADOS: 200,
};

const COLUNAS = [
  'ID', 'Data', 'Valor', 'Tipo', 'Pagador/Recebedor', 'Categoria',
  'Descrição', 'Arquivo', 'Texto OCR', 'Registrado em',
];

const MIME_POR_EXTENSAO = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
};

/* ------------------------------------------------------------------ */
/* Entrada: Atalho do iPhone                                           */
/* ------------------------------------------------------------------ */

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.token !== CONFIG.TOKEN) return json_({ ok: false, mensagem: 'Token inválido' });
    if (!d.arquivo_base64) return json_({ ok: false, mensagem: 'Arquivo não recebido' });

    const data = parseData_(d.data) || new Date();
    const valor = parseValor_(d.valor);
    const ext = String(d.extensao || 'pdf').toLowerCase().replace('.', '');
    const id = Utilities.getUuid().slice(0, 8);

    const nomeArquivo = [
      Utilities.formatDate(data, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
      limpa_(d.pessoa) || 'sem-nome',
      valor !== '' ? valor.toFixed(2) : 'sem-valor',
      id,
    ].join('_') + '.' + ext;

    const bytes = Utilities.base64Decode(String(d.arquivo_base64).replace(/\s/g, ''));
    const blob = Utilities.newBlob(bytes, MIME_POR_EXTENSAO[ext] || 'application/octet-stream', nomeArquivo);
    const arquivo = pastaDoMes_(data).createFile(blob);

    planilha_().appendRow([
      id,
      data,
      valor,
      d.tipo || '',
      d.pessoa || '',
      d.categoria || '',
      d.descricao || '',
      arquivo.getUrl(),
      String(d.ocr || '').slice(0, 5000),
      new Date(),
    ]);

    return json_({
      ok: true,
      mensagem: 'Comprovante salvo: ' + (d.pessoa || '') + ' ' + (valor !== '' ? 'R$ ' + valor.toFixed(2).replace('.', ',') : ''),
      id: id,
      link: arquivo.getUrl(),
    });
  } catch (err) {
    return json_({ ok: false, mensagem: 'Erro: ' + err.message });
  }
}

/* ------------------------------------------------------------------ */
/* Busca: página web                                                   */
/* ------------------------------------------------------------------ */

function doGet(e) {
  const token = (e && e.parameter && e.parameter.token) || '';
  if (token !== CONFIG.TOKEN) {
    return HtmlService.createHtmlOutput('<h3>Acesso negado</h3>');
  }
  const t = HtmlService.createTemplateFromFile('Busca');
  t.token = token;
  t.q = (e.parameter.q || '');
  t.categorias = categorias_();
  return t.evaluate()
    .setTitle('Comprovantes')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Chamada pela página de busca via google.script.run.
 * filtros: { texto, de, ate, min, max, categoria, tipo }
 *   de/ate no formato AAAA-MM-DD (input type=date)
 */
function buscar(token, filtros) {
  if (token !== CONFIG.TOKEN) throw new Error('Token inválido');
  filtros = filtros || {};

  const sh = planilha_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const linhas = sh.getRange(2, 1, n, COLUNAS.length).getValues();

  const texto = normaliza_(filtros.texto || '');
  const de = filtros.de ? new Date(filtros.de + 'T00:00:00') : null;
  const ate = filtros.ate ? new Date(filtros.ate + 'T23:59:59') : null;
  const min = filtros.min !== '' && filtros.min != null ? parseValor_(filtros.min) : '';
  const max = filtros.max !== '' && filtros.max != null ? parseValor_(filtros.max) : '';

  const resultado = linhas.filter(function (r) {
    const data = r[1] instanceof Date ? r[1] : parseData_(r[1]);
    const valor = typeof r[2] === 'number' ? r[2] : parseValor_(r[2]);
    if (de && (!data || data < de)) return false;
    if (ate && (!data || data > ate)) return false;
    if (min !== '' && (valor === '' || valor < min)) return false;
    if (max !== '' && (valor === '' || valor > max)) return false;
    if (filtros.categoria && r[5] !== filtros.categoria) return false;
    if (filtros.tipo && r[3] !== filtros.tipo) return false;
    if (texto) {
      const alvo = normaliza_([r[4], r[5], r[6], r[8], r[2]].join(' '));
      if (texto.split(/\s+/).some(function (p) { return alvo.indexOf(p) === -1; })) return false;
    }
    return true;
  });

  resultado.sort(function (a, b) { return new Date(b[1]) - new Date(a[1]); });

  return resultado.slice(0, CONFIG.MAX_RESULTADOS).map(function (r) {
    return {
      id: r[0],
      data: r[1] instanceof Date ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), 'dd/MM/yyyy') : String(r[1]),
      valor: typeof r[2] === 'number' ? r[2] : null,
      tipo: r[3],
      pessoa: r[4],
      categoria: r[5],
      descricao: r[6],
      link: r[7],
    };
  });
}

/* ------------------------------------------------------------------ */
/* Utilitários                                                         */
/* ------------------------------------------------------------------ */

/** Rode esta função uma vez pelo editor para criar a aba e autorizar o script. */
function configurarPlanilha() {
  planilha_();
  pastaRaiz_();
}

function planilha_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.SHEET_NAME);
    sh.appendRow(COLUNAS);
    sh.setFrozenRows(1);
    sh.getRange('B:B').setNumberFormat('dd/mm/yyyy');
    sh.getRange('C:C').setNumberFormat('"R$" #,##0.00');
    sh.getRange('J:J').setNumberFormat('dd/mm/yyyy hh:mm');
    sh.getRange(1, 1, 1, COLUNAS.length).setFontWeight('bold');
  }
  return sh;
}

function categorias_() {
  const sh = planilha_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const vals = sh.getRange(2, 6, n, 1).getValues().map(function (r) { return r[0]; }).filter(String);
  return Array.from(new Set(vals)).sort();
}

function pastaRaiz_() {
  const it = DriveApp.getFoldersByName(CONFIG.ROOT_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.ROOT_FOLDER_NAME);
}

function subpasta_(pai, nome) {
  const it = pai.getFoldersByName(nome);
  return it.hasNext() ? it.next() : pai.createFolder(nome);
}

function pastaDoMes_(data) {
  const tz = Session.getScriptTimeZone();
  const ano = subpasta_(pastaRaiz_(), Utilities.formatDate(data, tz, 'yyyy'));
  return subpasta_(ano, Utilities.formatDate(data, tz, 'MM'));
}

/** Aceita "dd/mm/aaaa", "dd/mm/aa" ou "aaaa-mm-dd". */
function parseData_(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  s = String(s).trim();
  let m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    let ano = Number(m[3]);
    if (ano < 100) ano += 2000;
    return new Date(ano, Number(m[2]) - 1, Number(m[1]));
  }
  m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return null;
}

/** Aceita "R$ 1.234,56", "1234,56", "1234.56", "150". Retorna número ou ''. */
function parseValor_(s) {
  if (s === null || s === undefined || s === '') return '';
  if (typeof s === 'number') return s;
  let t = String(s).replace(/[^\d.,-]/g, '');
  if (!t) return '';
  if (t.indexOf(',') !== -1) t = t.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(t);
  return isNaN(n) ? '' : n;
}

function normaliza_(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function limpa_(s) {
  return normaliza_(s || '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
