"""Renda media domiciliar per capita por municipio (Censo 2022, SIDRA 10295). Uso: python 2_renda_ibge.py <saida.csv>"""
import gzip, json, sys, urllib.request
URL = ("https://servicodados.ibge.gov.br/api/v3/agregados/10295/periodos/2022/variaveis/13431"
       "?localidades=N6[all]&classificacao=2[6794]|86[95251]|58[95253]")
b = urllib.request.urlopen(URL, timeout=120).read()
s = json.loads(gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b)[0]["resultados"][0]["series"]
with open(sys.argv[1], "w") as f:
    f.write("CO_MUNICIPIO,RENDA\n")
    for x in s:
        f.write(f"{x['localidade']['id']},{x['serie']['2022']}\n")
print(len(s), "municipios")
