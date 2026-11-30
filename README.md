# 🧾 Gerenciador de Comprovantes para iPhone

> **🎲 Novo:** [Portal de Sorteio](https://claude.ai/artifact/YDe4Gz9UrH6xs3WdLsW7W9), cadastro de nomes e posições com sorteio oficial verificável (impressão digital anunciada antes, contribuição do público e conferência independente). Código em [`app/sorteio.html`](app/sorteio.html); verificador em [`app/verificar_sorteio.py`](app/verificar_sorteio.py).

> **⚡ Versão pronta para usar:** [Cofre de Comprovantes](https://claude.ai/artifact/VFobBnWamiERVR8ezXjutQ), um app web que já funciona, sem nenhuma configuração. A IA lê o comprovante e os dados ficam salvos na sua conta claude.ai. O código está em [`app/comprovantes.html`](app/comprovantes.html). O guia abaixo (Atalhos + Google) é a alternativa para quem quer os dados no Google Drive.

Fluxo: você abre um comprovante (PDF ou imagem) no WhatsApp, no app do banco ou no e-mail → toca em **Compartilhar** → **Salvar Comprovante**. O iPhone lê o texto do comprovante e sugere valor e data. Você confirma, escolhe a categoria, e o arquivo vai para o **Google Drive** com uma linha registrada no **Google Sheets**. Para encontrar depois, você usa uma **página de busca** salva na Tela de Início.

---

## Passo 1 — Arquitetura: as duas opções

| | **Opção A — Atalhos + nuvem (low-code)** | **Opção B — App nativo SwiftUI** |
|---|---|---|
| Como funciona | Atalho na folha de compartilhamento → OCR nativo → envia para um Google Apps Script → Drive + Sheets | App com *Share Extension*, SwiftData, Vision (OCR), busca local com `#Predicate` |
| Tempo para ficar pronto | **1 a 2 horas, hoje** | Dias a semanas |
| Custo | Grátis (conta Google) | Mac com Xcode. Para instalar no iPhone por mais de 7 dias, Apple Developer (US$ 99/ano) |
| Onde ficam os dados | Google Drive e Sheets (acessa também pelo PC, compartilha com o contador) | No aparelho. Sincroniza pelo iCloud se você usar CloudKit |
| Offline | Precisa de internet para salvar | Funciona 100% offline |
| Busca | Página web com filtros, mais o app Planilhas | Interface nativa, a mais rápida |
| Manutenção | Mínima | Atualizar o app a cada versão do iOS |

**Alternativas para a Opção A:** dá para usar **Notion** no lugar do Sheets, mas o envio de arquivo pela API do Notion é bem mais trabalhoso no Atalhos. **Apple Notes/Arquivos** são simples, mas não registram metadados de forma pesquisável. Por isso este guia usa **Google Sheets + Drive + Apps Script**: o Atalho manda tudo em **uma única requisição** e o script cuida do resto.

### Resumo da Opção B (para o futuro)
- `@Model class Comprovante { var data: Date; var valor: Decimal; var tipo: String; var pessoa: String; var categoria: String; var textoOCR: String; @Attribute(.externalStorage) var arquivo: Data }`
- Um target **Share Extension** que recebe `UTType.pdf` e `UTType.image` e grava num App Group compartilhado com o app.
- OCR com `VNRecognizeTextRequest` (Vision) e `PDFKit` para PDFs com texto.
- Uma tela com `List` + `.searchable` + filtros por data e valor usando `#Predicate`.
- Se quiser seguir por esse caminho depois, este repositório pode receber o projeto Xcode.

---

## Passo 2 — Montando a Opção A

Tempo estimado: 30 a 60 minutos. Você precisa de uma conta Google, do app **Atalhos** (já vem no iPhone) e de um computador ou do navegador do iPhone para a parte do Google.

### 2.1 Banco de dados (Google Sheets)

1. Acesse [sheets.new](https://sheets.new) e dê o nome **Comprovantes** à planilha.
2. Não precisa criar colunas na mão: o script cria a aba `Comprovantes` com estas colunas:

| Coluna | Conteúdo | Exemplo |
|---|---|---|
| A — ID | Código curto único | `3f9a1c2b` |
| B — Data | Data do pagamento | `21/11/2026` |
| C — Valor | Número em R$ | `R$ 150,00` |
| D — Tipo | `Paguei` ou `Recebi` | `Paguei` |
| E — Pagador/Recebedor | Nome | `João da Silva` |
| F — Categoria | Lista fixa sua | `Moradia` |
| G — Descrição | Observação livre (opcional) | `Aluguel nov` |
| H — Arquivo | Link do arquivo no Drive | `https://drive.google.com/...` |
| I — Texto OCR | Todo o texto lido do comprovante (deixa a busca muito melhor) | `Pix enviado... R$ 150,00...` |
| J — Registrado em | Quando você salvou | `21/11/2026 14:32` |

Os arquivos ficam no Drive em `Comprovantes/AAAA/MM/`, com nomes como `2026-11-21_joao-da-silva_150.00_3f9a1c2b.pdf`.

### 2.2 Backend (Google Apps Script)

1. Na planilha, abra **Extensões → Apps Script**.
2. Apague o conteúdo de `Código.gs` e cole o conteúdo de [`apps-script/Code.gs`](apps-script/Code.gs).
3. **Troque o token** na linha `TOKEN: 'TROQUE-POR-UMA-SENHA-LONGA'` por uma senha longa e aleatória, por exemplo `cmp-8f2K9xQ7vLm3`. Guarde essa senha: ela vai no Atalho.
4. Clique em **+ → HTML**, dê o nome **`Busca`** (sem `.html`) e cole o conteúdo de [`apps-script/Busca.html`](apps-script/Busca.html).
5. Salve (ícone de disquete). No menu de funções, selecione **`configurarPlanilha`** e clique em **Executar**. Autorize o acesso: *Avançado → Acessar (não seguro)* é normal, porque o script é seu.
6. Clique em **Implantar → Nova implantação**:
   - Tipo: **App da Web**
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**. É o que permite o Atalho enviar dados. Quem não tiver o token não consegue gravar nem buscar nada.
7. Copie a **URL do app da Web**, que termina em `/exec`. Vamos chamá-la de `SUA_URL`.

> ⚠️ Sempre que alterar o código, use **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão**. Assim a URL continua a mesma.

### 2.3 O Atalho "Salvar Comprovante" (Share Sheet)

No iPhone, abra **Atalhos → +**, dê o nome **Salvar Comprovante** e escolha um ícone. Os nomes das ações estão em português, com o nome em inglês entre parênteses caso seu iPhone esteja em inglês.

**Configuração da entrada.** Toque no ⓘ (ou no nome do atalho, no topo):
- Ative **Mostrar na Folha de Compartilhamento** (*Show in Share Sheet*).
- Em **Recebe**, deixe só **Imagens**, **PDFs** e **Arquivos**.
- Em **Se não houver entrada**, escolha **Solicitar Arquivos**. Assim o atalho também funciona aberto direto, escolhendo um arquivo.

**Ações, em ordem:**

```
 1. Obter Detalhes dos Arquivos (Get Details of Files)
      Detalhe: Extensão do Arquivo   — de: Entrada do Atalho
      → Toque no resultado › Renomear para: Extensao

 2. Se (If)  Extensao  é  pdf
 3.    Obter Texto do PDF (Get Text from PDF)  — de: Entrada do Atalho
 4.    Definir Variável (Set Variable)  TextoOCR  = Texto do PDF
 5.    Definir Variável  Arquivo  = Entrada do Atalho
 6.    Texto  "pdf"  →  Definir Variável  Ext
 7. Senão (Otherwise)
 8.    Converter Imagem (Convert Image)  Entrada do Atalho  para JPEG
 9.    Definir Variável  Arquivo  = Imagem Convertida
10.    Extrair Texto da Imagem (Extract Text from Image)  — de: Imagem Convertida
11.    Definir Variável  TextoOCR  = Texto
12.    Texto  "jpg"  →  Definir Variável  Ext
13. Fim do Se (End If)
```

**Leitura automática do valor e da data (OCR):**

```
14. Corresponder Texto (Match Text)
      Padrão:  R\$\s*\d{1,3}(\.\d{3})*,\d{2}
      em: TextoOCR
15. Obter Item da Lista (Get Item from List)  — Primeiro Item — de: Correspondências
      → Renomear para: ValorLido

16. Corresponder Texto
      Padrão:  \d{2}/\d{2}/\d{4}
      em: TextoOCR
17. Obter Item da Lista  — Primeiro Item
      → Renomear para: DataLida
```

**Confirmação rápida (você só ajusta o que o OCR errou):**

```
18. Solicitar Entrada (Ask for Input)
      Pergunta: "Valor (R$)"   Tipo: Texto   Texto Padrão: ValorLido
      → Renomear: Valor
19. Solicitar Entrada
      Pergunta: "Data (dd/mm/aaaa)"   Tipo: Texto   Texto Padrão: DataLida
      → Renomear: Data
20. Solicitar Entrada
      Pergunta: "Pagador / Recebedor"   Tipo: Texto
      → Renomear: Pessoa
21. Escolher do Menu (Choose from Menu)  "Tipo?"  opções: Paguei | Recebi
      ▸ Paguei:  Texto "Paguei"
      ▸ Recebi:  Texto "Recebi"
    Fim do Menu  → Renomear o resultado do menu: Tipo
22. Lista (List):  Moradia, Alimentação, Transporte, Saúde, Impostos,
                   Fornecedores, Clientes, Salário, Outros
23. Escolher da Lista (Choose from List)  "Categoria"
      → Renomear: Categoria
24. Solicitar Entrada  "Descrição (opcional)"   Tipo: Texto
      → Renomear: Descricao
```

> 💡 Se o comprovante não tiver data, a data fica em branco e o script usa a data de hoje. A Descrição pode ficar vazia.

**Envio para a nuvem:**

```
25. Codificar em Base64 (Base64 Encode)
      Modo: Codificar   Quebras de Linha: Nenhuma   — de: Arquivo
      → Renomear: Base64

26. Obter Conteúdo do URL (Get Contents of URL)
      URL: SUA_URL
      Método: POST
      Corpo da Solicitação: JSON
        token           (Texto)  sua senha do passo 2.2
        data            (Texto)  Data
        valor           (Texto)  Valor
        tipo            (Texto)  Tipo
        pessoa          (Texto)  Pessoa
        categoria       (Texto)  Categoria
        descricao       (Texto)  Descricao
        extensao        (Texto)  Ext
        ocr             (Texto)  TextoOCR
        arquivo_base64  (Texto)  Base64

27. Obter Valor do Dicionário (Get Dictionary Value)  chave: mensagem
28. Mostrar Notificação (Show Notification)  Valor do Dicionário
```

**Teste:** abra um comprovante de Pix no app do banco ou no WhatsApp → **Compartilhar** → role a lista de apps → **Salvar Comprovante**. Na primeira vez, o iOS pergunta se o atalho pode acessar `script.google.com`: toque em **Permitir Sempre**. A notificação deve dizer *"Comprovante salvo: …"*, e a linha aparece na planilha.

> Dica: na folha de compartilhamento, toque em **Editar Ações** e marque o atalho como **Favorito** para ele aparecer no topo.

#### Problemas comuns
| Sintoma | Causa provável | Como resolver |
|---|---|---|
| "Token inválido" | Token diferente no Atalho e no script | Copie de novo, sem espaços |
| Erro de HTML ou "Página não encontrada" | URL errada ou implantação antiga | Use a URL `/exec` e publique uma **Nova versão** |
| ValorLido vazio | O banco escreve o valor sem "R$" | Troque o padrão por `\d{1,3}(\.\d{3})*,\d{2}` |
| PDF sem texto | PDF que é só uma imagem escaneada | Abra o PDF, faça uma captura de tela e compartilhe a imagem |
| O atalho não aparece no WhatsApp | Tipo de entrada desmarcado | Confira se **Imagens**, **PDFs** e **Arquivos** estão marcados |

---

## Passo 3 — Busca no dia a dia

### 3.1 Página de busca (recomendado)
1. No Safari do iPhone, abra `SUA_URL?token=SUA_SENHA`.
2. Toque em **Compartilhar → Adicionar à Tela de Início** e dê o nome **Comprovantes**.

A página tem:
- **Busca por texto:** procura no nome, na categoria, na descrição **e em todo o texto lido do comprovante**. Dá para buscar o CPF/CNPJ, o ID da transação ou parte de um nome que você nem digitou.
- **Filtros:** período (de/até), valor mínimo e máximo, categoria, Paguei/Recebi.
- **Resumo:** quantidade de comprovantes encontrados e o saldo (recebido − pago).
- Tocar num item **abre o arquivo original** no Drive.

### 3.2 Atalho "Buscar Comprovante" (opcional, funciona pela Siri)
```
1. Solicitar Entrada  "Buscar o quê?"  → Renomear: Termo
2. Codificar URL (URL Encode)  Termo
3. URL:  SUA_URL?token=SUA_SENHA&q=[URL Codificada]
4. Abrir URLs (Open URLs)
```
Depois é só dizer: *"E aí Siri, Buscar Comprovante"*.

### 3.3 App Google Planilhas
Abra a planilha no app **Google Planilhas** → selecione a linha 1 → **Criar filtro**. Você filtra por qualquer coluna, e o link da coluna H abre o arquivo. É útil para fazer somas por categoria ou mandar a planilha para o contador.

---

## Segurança e privacidade
- O token é a única proteção da URL. Use uma senha longa e não compartilhe a URL com o token.
- Os arquivos ficam no **seu** Google Drive, com acesso privado. O link da coluna H só abre para quem estiver logado na sua conta.
- O OCR é feito **no próprio iPhone**. Só o texto e o arquivo vão para a sua conta Google.
- Para trocar o token: altere no `Code.gs`, publique uma **Nova versão** e atualize o Atalho e o favorito da Tela de Início.

## Estrutura do repositório
```
README.md              ← este guia
apps-script/Code.gs    ← backend: recebe o upload, salva no Drive e no Sheets, faz a busca
apps-script/Busca.html ← página de busca com filtros (abre no iPhone)
```
