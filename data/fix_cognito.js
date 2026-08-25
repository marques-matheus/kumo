const { CognitoIdentityProviderClient, ListUsersCommand, AdminSetUserPasswordCommand } = require("@aws-sdk/client-cognito-identity-provider");

const NEW_REGION = "us-east-1";
const NEW_USER_POOL_ID = "";
const NEW_CREDENTIALS = {
  accessKeyId: "",
  secretAccessKey: "",
};

const newClient = new CognitoIdentityProviderClient({
  region: NEW_REGION,
  credentials: NEW_CREDENTIALS,
});

async function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fixUsers() {
  console.log("Iniciando correção do status dos usuários...");

  let paginationToken = undefined;

  do {
    const listCommand = new ListUsersCommand({
      UserPoolId: NEW_USER_POOL_ID,
      PaginationToken: paginationToken,
    });

    const listResponse = await newClient.send(listCommand);
    const users = listResponse.Users || [];

    for (const user of users) {
      if (user.UserStatus === "FORCE_CHANGE_PASSWORD") {
        const setPasswordCommand = new AdminSetUserPasswordCommand({
          UserPoolId: NEW_USER_POOL_ID,
          Username: user.Username,
          Password: "TempPassword123!@#", // Uma senha complexa dummy
          Permanent: true // Isso muda o status para CONFIRMED!
        });

        try {
          await newClient.send(setPasswordCommand);
          console.log(`✅ Status corrigido para CONFIRMED: ${user.Username}`);
        } catch (err) {
          console.error(`❌ Erro ao corrigir ${user.Username}:`, err.message);
        }
        await delay(200);
      } else {
        console.log(`Ignorando ${user.Username}, status já é ${user.UserStatus}`);
      }
    }

    paginationToken = listResponse.PaginationToken;
  } while (paginationToken);

  console.log("Correção finalizada!");
}

fixUsers().catch(console.error);
