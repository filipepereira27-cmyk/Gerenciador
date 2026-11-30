#!/usr/bin/env python3
"""Verificador independente do Portal de Sorteio.

Uso:
    python3 verificar_sorteio.py sorteio.json
    (ou cole os dados de verificação pela entrada padrão)

O arquivo é o texto copiado no botão "Copiar dados de verificação" do histórico.
O script refaz toda a conta, sem usar nada do portal, e confere:
  1. se as listas batem com o resumo (SHA-256) registrado ao travar;
  2. se a chave revelada gera a impressão digital anunciada antes do sorteio;
  3. se o resultado recalculado é idêntico ao registrado.
"""
import hashlib
import json
import sys


def sha_hex(texto: str) -> str:
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()


def texto_listas(nomes, posicoes):
    return ("NOMES:%d\n" % len(nomes)) + "\n".join(nomes) + ("\nPOSICOES:%d\n" % len(posicoes)) + "\n".join(posicoes)


def sortear(nomes, posicoes, segredo, publico):
    list_hash = sha_hex(texto_listas(nomes, posicoes))
    semente = sha_hex(segredo + "|" + publico + "|" + list_hash)

    def numeros():
        k = 0
        while True:
            bloco = hashlib.sha256((semente + ":" + str(k)).encode("utf-8")).digest()
            for p in range(0, 32, 4):
                yield int.from_bytes(bloco[p:p + 4], "big")
            k += 1

    fonte = numeros()

    def rand_int(maximo):
        limite = (2 ** 32 // maximo) * maximo
        while True:
            x = next(fonte)
            if x < limite:
                return x % maximo

    a = list(nomes)
    for i in range(len(a) - 1, 0, -1):
        j = rand_int(i + 1)
        a[i], a[j] = a[j], a[i]
    pares = [{"posicao": pos, "nome": a[i] if i < len(a) else None} for i, pos in enumerate(posicoes)]
    return list_hash, pares, a[len(posicoes):]


def main():
    dados = json.load(open(sys.argv[1], encoding="utf-8")) if len(sys.argv) > 1 else json.load(sys.stdin)
    list_hash, pares, sobra = sortear(dados["nomes"], dados["posicoes"], dados["segredo"], dados.get("publico", ""))
    checagens = [
        (list_hash == dados["listHash"], "Listas iguais às travadas antes do sorteio"),
        (sha_hex(dados["segredo"]) == dados["compromisso"], "Chave revelada corresponde à impressão digital anunciada"),
        (dados["compromisso"][:8].upper() == dados["codigo"], "Código do sorteio corresponde à impressão digital"),
        (pares == dados["pares"] and sobra == dados.get("sobra", []), "Resultado recalculado é idêntico ao registrado"),
    ]
    print("Sorteio #%s" % dados["codigo"])
    for ok, texto in checagens:
        print(("  OK    " if ok else "  FALHA ") + texto)
    print()
    for p in pares:
        print("  %s: %s" % (p["posicao"], p["nome"] or "Vaga"))
    if sobra:
        print("  Sem posição: " + ", ".join(sobra))
    tudo_ok = all(ok for ok, _ in checagens)
    print("\nRESULTADO CONFERIDO" if tudo_ok else "\nATENÇÃO: o sorteio NÃO confere")
    sys.exit(0 if tudo_ok else 1)


if __name__ == "__main__":
    main()
