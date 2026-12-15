# MonitorApp

App Android (Expo / React Native) para monitorizar **lives**, **anúncios/produtos** e **notícias** em várias plataformas.
As páginas abrem dentro do próprio app num visualizador com navegação integrada, há **histórico de lives** com duração e um gestor de **downloads** para ficheiros com link direto.

- Servidor (Render): `https://monitorapp-server.onrender.com`
- Código do servidor: `server/`

## Funcionalidades

- **Lives em várias plataformas**: Twitch, YouTube, Kick, DLive, Bilibili, Soop/Afreeca com deteção nativa; Trovo, Rumble, Nimo, Facebook, TikTok, VK, OK.ru, X, Bigo e outras páginas públicas com deteção genérica por metadados (`isLive`, `BroadcastEvent`, `og:type=video.live`…).
- **Plataformas com login** (OnlyFans, Instagram, e páginas que exigem sessão) aparecem como **“Requer login”** em vez de “Desconhecido”.
- **Histórico de lives**: cada sessão fica registada com plataforma, início, fim e duração; há resumo (sessões, tempo total, a decorrer) e filtros.
- **Downloads**: o visualizador interceta downloads de ficheiros diretos (MP4, MKV, MP3, PDF, ZIP, imagens…) e guarda-os dentro do app; podes partilhar/guardar no telemóvel ou apagar. Streams HLS (`.m3u8`) não são gravados — usa o botão de download da própria página.
- **Pesquisa e filtros** em “Meus Monitores”, estatísticas no Home e notificações com plataforma e categoria.

> Só são descarregados ficheiros que a própria página disponibiliza por link direto. O app não faz scraping, não grava streams de terceiros e não contorna logins/paywalls.

## Estrutura

| Ficheiro | Função |
|---|---|
| `index.js` | Entry point do Expo (`registerRootComponent`) |
| `app.js` | Navegação em stack (Home, Monitores, Notificações, Histórico, Downloads, Visualizador) |
| `Home.js` | Formulário para adicionar monitores, estatísticas e atalhos |
| `Feed.js` | Lista de monitores com pesquisa, filtros por categoria, plataforma e link para o histórico |
| `History.js` | Histórico de sessões de live (início, fim, duração, filtros) |
| `Downloads.js` | Ficheiros descarregados (partilhar/guardar/apagar) |
| `Viewer.js` | WebView com Voltar/Avançar/Recarregar/Navegador e botão de download |
| `Notifications.js` | Notificações dentro do app (atualização automática a cada 20 s) |
| `lib/api.js` | Comunicação com o servidor (timeout de 65 s para o cold start do Render) |
| `lib/theme.js` | Cores, categorias, plataformas, estados, validação de URLs e datas/durações |
| `lib/downloads.js` | Downloads com `expo-file-system`, progresso e partilha (`expo-sharing`) |
| `components/` | `StatusBadge` e `ScreenState` (loading/erro/vazio) |
| `server/index.js` | API Express, ciclo de verificação e gestão de monitores/notificações |
| `server/platforms.js` | Deteção de lives por plataforma + fallback genérico |
| `server/history.js` | Histórico de sessões em SQLite (`node:sqlite`) com fallback em memória |

## 1. Correr a app com Expo Go (mais rápido)

No telemóvel Android, instala o **Expo Go** da Play Store.

No PC, dentro desta pasta:

```powershell
cd "C:\Users\Hetilson Guadalupe\Documents\appmaster"
npm install
npm start
```

Aparece um QR code no terminal. Abre o Expo Go → **Scan QR code** e aponta para o código.
O telemóvel e o PC devem estar na mesma rede Wi-Fi. Se a rede bloquear, usa:

```powershell
npx expo start --tunnel
```

> Os downloads usam `expo-file-system` e `expo-sharing`. No Expo Go funcionam, mas para a experiência final usa o APK.

## 2. Compilar o APK (EAS Build — na nuvem, sem Android Studio)

1. Instala a CLI do EAS (uma vez):

```powershell
npm install -g eas-cli
```

2. Inicia sessão na conta Expo dona do projecto (`nora12`):

```powershell
eas login
```

3. Gera o APK (perfil `preview`):

```powershell
cd "C:\Users\Hetilson Guadalupe\Documents\appmaster"
eas build -p android --profile preview
```

No fim, o terminal dá um link para descarregar o **APK**. Passa-o para o telemóvel, permite a instalação de fontes desconhecidas e instala.

Para a **Play Store** (gera `.aab`):

```powershell
eas build -p android --profile production
eas submit -p android
```

> O projecto já está ligado ao EAS (`projectId` em `app.json`, `owner: nora12`).
> Se o EAS pedir para criar/associar o projecto, aceita.

### Alternativa: build local (precisa de Android Studio + SDK)

```powershell
npx expo prebuild --platform android
npx expo run:android --variant release
```

O APK fica em `android\app\build\outputs\apk\release\`.

## 3. Como usar a app

1. **Home**: cola a URL da página (ex.: `https://twitch.tv/nome_do_canal`), escolhe a categoria e toca em **Adicionar monitor**. Vês também estatísticas e atalhos para Histórico e Downloads.
2. **Monitores**: pesquisa por URL/plataforma, filtra por categoria, vê o estado atual (Em direto / Offline / Requer login / Disponível / Esgotado / X manchetes / Erro), abre a página ou o histórico daquele monitor.
3. **Histórico**: sessões de live com plataforma, início, fim e duração; filtros “Todas / A decorrer / Concluídas”.
4. **Visualizador**: a página abre dentro do app; a barra inferior tem Voltar/Avançar/Recarregar/**Guardar**/Navegador. O botão “Guardar” descarrega ficheiros com link direto e mostra o progresso.
5. **Downloads**: lista dos ficheiros guardados; usa **Guardar / Partilhar** para os mover para os Downloads do telemóvel ou enviar para outra app.
6. **Notificações**: sempre que um monitor muda de estado, aparece um aviso (atualiza sozinho a cada 20 s; podes puxar para atualizar).

## 4. Configurações úteis

- **Outro servidor**: cria um ficheiro `.env` nesta pasta com:
  ```
  EXPO_PUBLIC_SERVER_URL=https://o-teu-servidor.exemplo.com
  ```
- **Rede lenta / servidor do Render a acordar**: a primeira chamada pode levar até ~1 minuto; a app avisa e permite tentar novamente.
- **Notificações**: ficam em memória no servidor (as últimas 50/200). Se o Render reiniciar, são limpas.
- **Histórico no Render**: o servidor usa SQLite em `server/data/history.db`, mas o disco do Render é efémero — em cada redeploy/reinício o ficheiro desaparece. Para histórico permanente, monta um disco persistente no Render (ou usa uma base de dados externa) e define `DATA_DIR`.
- **Categorias suportadas pelo servidor**: `live` (Lives), `product` (Anúncios), `news` (Notícias).

## 5. Servidor (atualizar no Render)

O servidor verifica imediatamente ao adicionar um monitor e depois a cada 60 s, deteta lives por plataforma, grava sessões e expõe `/api/history` e `/api/monitors/:id/history`.

Para publicar alterações, faz commit e push para o repositório `monitorapp-server`; o Render faz deploy automático:

```powershell
cd "C:\Users\Hetilson Guadalupe\Documents\appmaster"
git add server/index.js server/platforms.js server/history.js .gitignore
git commit -m "Multi-platform live detection and history"
git push
```

Testar localmente:

```powershell
cd server
npm install
npm start
# servidor em http://localhost:3000
# histórico em server/data/history.db
```

Endpoints principais:

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/` | Estado do serviço, nº de monitores/notificações/sessões |
| `POST` | `/api/add-monitor` | Adiciona monitor (`url`, `tipo`, `userId`) |
| `GET` | `/api/monitors` | Lista monitores e último estado |
| `DELETE` | `/api/monitor/:id` | Remove monitor e fecha a sessão aberta |
| `GET` | `/api/notifications` | Últimas notificações |
| `GET` | `/api/history` | Histórico global (`?monitorId=&limit=`) |
| `GET` | `/api/monitors/:id/history` | Histórico de um monitor |
