# kyra-cli

CLI oficial da **KyraCloud** para gerenciar seus apps pelo terminal, usando a API pública (`/api/v1`).

- Sem dependências (Node.js 18+)
- Autenticação por chave pessoal `kyc_...` (crie em **Configurações > Chaves de API** no painel)

## Instalação

### Pelo Git (recomendado)
```bash
npm install -g git+https://github.com/AmdVxJulia/kyra-cli.git
```

### Manual
```bash
git clone https://github.com/AmdVxJulia/kyra-cli.git
cd kyra-cli
npm install -g .
```

> Você **não** precisa hospedar nada: a CLI é só um programa local que chama a API da KyraCloud (`https://privado.kyrohub.online`). O repositório aqui serve só para distribuir/instalar a CLI.

## Uso

```bash
kyra login            # guarda sua chave (kyc_...)
kyra whoami           # sua conta e escopos da chave
kyra plan             # limites/uso do plano
kyra apps             # lista seus apps
kyra app <id|nome>    # detalhes do app
kyra stats <app>      # RAM/CPU/uptime
kyra logs <app> -n 100 --error -f
kyra start <app>      # (escopo control)
kyra stop <app>
kyra restart <app>
kyra status           # saúde da plataforma (sem chave)
```

Opções: `--json` (saída crua), `--help`, `--version`.

Variáveis de ambiente (opcionais): `KYRA_API_KEY`, `KYRA_API_URL`.
A chave fica salva em `~/.kyracloudrc` (permissão 600).
