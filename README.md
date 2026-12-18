# Quiz Bíblico Teen (Kahoot bíblico para adolescentes)

React + Vite + Capacitor + Firebase (Auth anônimo + Firestore, plano Spark gratuito).

## 1. Firebase (grátis)
1. console.firebase.google.com > criar projeto (sem Analytics).
2. Authentication > Sign-in method > ativar **Anônimo**.
3. Firestore Database > criar banco (modo produção) > aba Regras > colar o conteúdo de `firestore.rules` > Publicar.
4. Configurações do projeto > Seus apps > Web (`</>`) > copiar o `firebaseConfig` para `src/firebaseConfig.js`.

## 2. Gerar o APK (grátis, GitHub Actions)
1. Crie um repositório no GitHub e envie estes arquivos (branch `main`).
2. Aba **Actions** > workflow "Build APK" (roda sozinho a cada push, ou use "Run workflow").
3. Ao terminar (~5 min), baixe o artefato **quiz-biblico-teen-apk** (zip com `app-debug.apk`).
4. Envie o `app-debug.apk` em https://applive.lambdatest.com/app

## Como jogar
Professor: "Sou professor" > mostra o PIN. Alunos: PIN + apelido > "Entrar". Professor inicia; 10 perguntas, 20s cada; quanto mais rápido, mais pontos (500–1000).
Para testar sozinho, abra duas sessões (LambdaTest + navegador via `npm run dev`).

Edite as perguntas em `src/questions.js`.
