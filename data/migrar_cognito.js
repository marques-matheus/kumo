const { CognitoIdentityProviderClient, ListUsersCommand, AdminCreateUserCommand } = require("@aws-sdk/client-cognito-identity-provider");

// =====================================================================
// CONFIGURAÇÕES
// Preencha as chaves e os IDs dos User Pools
// =====================================================================

// Conta AWS ANTIGA
const OLD_REGION = "us-east-1";
const OLD_USER_POOL_ID = ""; // Substitua pelo Pool ID antigo
const OLD_CREDENTIALS = {
  accessKeyId: "",
  secretAccessKey: "",
};

// Conta AWS NOVA
const NEW_REGION = "us-east-1";
const NEW_USER_POOL_ID = ""; // Esse já é o seu Pool ID novo!
const NEW_CREDENTIALS = {
  accessKeyId: "",
  secretAccessKey: "",
};

// =====================================================================
// SCRIPT DE MIGRAÇÃO
// =====================================================================

const oldClient = new CognitoIdentityProviderClient({
  region: OLD_REGION,
  credentials: OLD_CREDENTIALS,
});

const newClient = new CognitoIdentityProviderClient({
  region: NEW_REGION,
  credentials: NEW_CREDENTIALS,
});

async function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function migrateUsers() {
  console.log("Iniciando migração de usuários do Cognito...");

  let paginationToken = undefined;
  let totalMigrated = 0;
  let totalErrors = 0;

  do {
    // 1. Busca usuários da conta antiga
    const listCommand = new ListUsersCommand({
      UserPoolId: OLD_USER_POOL_ID,
      PaginationToken: paginationToken,
    });

    const listResponse = await oldClient.send(listCommand);
    const users = listResponse.Users || [];

    for (const user of users) {
      // Ignorar usuários que não têm email ou estão desabilitados
      const emailAttr = user.Attributes.find((attr) => attr.Name === "email");
      if (!emailAttr) {
        console.log(`Pulando usuário ${user.Username}: sem email.`);
        continue;
      }

      // Prepara atributos para a conta nova
      // Você pode ignorar atributos do sistema como sub e identidades externas se houver
      const attributesToKeep = user.Attributes.filter((attr) =>
        !["sub", "identities"].includes(attr.Name)
      );

      // Algumas contas exigem email_verified como string "true"
      const emailVerifiedAttr = attributesToKeep.find(a => a.Name === "email_verified");
      if (!emailVerifiedAttr) {
        attributesToKeep.push({ Name: "email_verified", Value: "true" });
      } else {
        emailVerifiedAttr.Value = "true";
      }

      const createCommand = new AdminCreateUserCommand({
        UserPoolId: NEW_USER_POOL_ID,
        Username: emailAttr.Value, // O novo pool exige que o username seja o email
        UserAttributes: attributesToKeep,
        MessageAction: "SUPPRESS", // SUPPRESS = Não enviar email de senha temporária
      });

      try {
        await newClient.send(createCommand);
        console.log(`✅ Usuário criado: ${emailAttr.Value}`);
        totalMigrated++;
      } catch (error) {
        if (error.name === "UsernameExistsException") {
          console.log(`⚠️  Usuário já existe na conta nova: ${emailAttr.Value}`);
        } else {
          console.error(`❌ Erro ao criar usuário ${emailAttr.Value}:`, error.message);
          totalErrors++;
        }
      }

      // Pequeno delay para evitar Rate Limit (TooManyRequestsException)
      await delay(200);
    }

    paginationToken = listResponse.PaginationToken;
  } while (paginationToken);

  console.log("======================================");
  console.log("Migração Finalizada!");
  console.log(`Total Sucesso: ${totalMigrated}`);
  console.log(`Total Erros: ${totalErrors}`);
  console.log("======================================");
}

migrateUsers().catch(console.error);
