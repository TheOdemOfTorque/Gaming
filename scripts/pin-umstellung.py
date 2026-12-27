#!/usr/bin/env python3
"""PIN-Prüfwerte auf dem Server umstellen oder die alten Werte leeren (Gruppen schützen, Teil 1).

  python3 scripts/pin-umstellung.py <Server-Adresse> umstellen   wiederholbar, bis nichts mehr fehlt
  python3 scripts/pin-umstellung.py <Server-Adresse> leeren      danach geht es nicht mehr zurück zum Server von 2.17

Die Master-PIN wird verdeckt abgefragt. Sie steht so weder im Befehlsverlauf noch in einer Datei.
"""
import getpass
import hashlib
import json
import sys
import urllib.error
import urllib.request


def rufe(adresse, pfad, pin_wert):
    anfrage = urllib.request.Request(
        adresse.rstrip("/") + pfad,
        data=json.dumps({"masterPinHash": pin_wert}).encode(),
        # Ohne eigenen Namen meldet sich Python als „Python-urllib“, das sperren manche Schutzregeln.
        headers={"Content-Type": "application/json", "User-Agent": "rechenheld-pin-umstellung"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(anfrage, timeout=30) as antwort:
            return json.load(antwort)
    except urllib.error.HTTPError as e:
        sys.exit(f"Abgebrochen, Server meldet {e.code}: {e.read().decode(errors='replace')}")
    except urllib.error.URLError as e:
        sys.exit(f"Abgebrochen, Server nicht erreichbar: {e.reason}")


def main():
    if len(sys.argv) != 3 or sys.argv[2] not in ("umstellen", "leeren"):
        sys.exit(__doc__)
    adresse, was = sys.argv[1], sys.argv[2]
    if not adresse.startswith(("https://", "http://localhost:")):
        sys.exit("Die Adresse muss mit https:// beginnen, sonst ginge die PIN unverschlüsselt durchs Netz.")
    if was == "leeren" and input("Nach dem Leeren führt kein Weg zurück. Zum Fortfahren LEEREN eintippen: ") != "LEEREN":
        sys.exit("Nichts geändert.")
    pin_wert = hashlib.sha256(getpass.getpass("Master-PIN: ").encode()).hexdigest()

    if was == "leeren":
        rufe(adresse, "/api/admin/pin-altwerte-leeren", pin_wert)
        print("Alte Prüfwerte sind geleert.")
        return
    while True:
        r = rufe(adresse, "/api/admin/pin-umstellung", pin_wert)
        print(f"umgestellt: {r['umgestellt']}, fehlen noch: {r['fehlen']}")
        if r["fehlen"] == 0:
            print("Fertig. Bitte jetzt mit einem Testkind anmelden.")
            return
        if r["umgestellt"] == 0:
            sys.exit("Es fehlen noch Zeilen, aber keine ließ sich umstellen. Bitte später noch einmal starten.")


if __name__ == "__main__":
    main()
