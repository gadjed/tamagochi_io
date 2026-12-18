# AGENTS.md

## Проєкт
Tamagochi.io — 3D браузерна гра (Vite + TypeScript + three.js). Робоча ветка: `feature/cats-decor-versioning`.

## Реліз
- Версія — у `package.json`; зміни — у `src/release.ts` (RELEASE_NOTES) і `GAME_DESIGN.md` (етап «зараз» — на останнього).
- Перед комітом: `npx tsc --noEmit && npx vitest run && npm run build`.
- Повідомлення коміту: `Tamagochi.io <версія>: <що змінилось>` (українською; без Co-Authored-By).
- Пуш: `git push origin feature/cats-decor-versioning`.

## Прод (localPC)
Прод — Vite dev-сервер (`npm run dev`, порт 3000) із `D:\tamagochi_io` на Windows-машині `localPC` (ssh, user alex).

Оновити прод:
```
ssh localPC "git -C D:\\tamagochi_io pull --ff-only"
```
Перезапуск не потрібен — Vite сам підхоплює зміни.

Перевірити, що прод віддає нову версію:
```
ssh localPC "curl -s http://127.0.0.1:3000/src/release.ts | findstr <версія>"
```