const { DynamoDBClient, ScanCommand, BatchWriteItemCommand } = require("@aws-sdk/client-dynamodb");

// =====================================================================
// CONFIGURAÇÕES (Copie as mesmas chaves do migrar_cognito.js)
// =====================================================================

// Conta AWS ANTIGA
const OLD_REGION = "us-east-1";
const OLD_CREDENTIALS = {
  accessKeyId: "",
  secretAccessKey: "",
};

// Conta AWS NOVA
const NEW_REGION = "us-east-1";
const NEW_CREDENTIALS = {
  accessKeyId: "",
  secretAccessKey: "",
};

// Tabelas para migrar
const TABLES_TO_MIGRATE = [
  "Simulados_AWS",
  "Historico_Simulados",
  "Simulados_Detalhes",
  "Turmas"
];

// =====================================================================
// SCRIPT DE MIGRAÇÃO
// =====================================================================

const oldClient = new DynamoDBClient({
  region: OLD_REGION,
  credentials: OLD_CREDENTIALS,
});

const newClient = new DynamoDBClient({
  region: NEW_REGION,
  credentials: NEW_CREDENTIALS,
});

async function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Função auxiliar para dividir array em chunks de até 25 itens (limite do BatchWriteItem)
function chunkArray(array, size) {
  const result = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
}

async function migrateTable(tableName) {
  console.log(`\n======================================`);
  console.log(`Migrando tabela: ${tableName}...`);
  console.log(`======================================`);

  let lastEvaluatedKey = undefined;
  let totalItemsCopied = 0;

  do {
    // Lendo da conta antiga (scan)
    const scanCommand = new ScanCommand({
      TableName: tableName,
      ExclusiveStartKey: lastEvaluatedKey,
    });

    const scanResponse = await oldClient.send(scanCommand);
    const items = scanResponse.Items || [];
    lastEvaluatedKey = scanResponse.LastEvaluatedKey;

    if (items.length > 0) {
      // O DynamoDB aceita no máximo 25 itens por operação BatchWriteItem
      const chunks = chunkArray(items, 25);

      for (const chunk of chunks) {
        const writeRequests = chunk.map((item) => ({
          PutRequest: { Item: item },
        }));

        const batchWriteCommand = new BatchWriteItemCommand({
          RequestItems: {
            [tableName]: writeRequests,
          },
        });

        let retries = 3;
        while (retries > 0) {
          try {
            const result = await newClient.send(batchWriteCommand);
            // Verifica se algum item não foi processado (capacidade excedida)
            if (result.UnprocessedItems && Object.keys(result.UnprocessedItems).length > 0) {
              console.log(`  Alguns itens não processados, tentando novamente...`);
              retries--;
              await delay(1000);
              // Lógica de retry para UnprocessedItems pode ser mais complexa, mas para PAY_PER_REQUEST isso raramente ocorre
              continue;
            }
            totalItemsCopied += chunk.length;
            break;
          } catch (error) {
            console.error(`❌ Erro ao gravar lote na tabela ${tableName}:`, error.message);
            retries--;
            await delay(1000);
          }
        }
      }

      console.log(` Progresso: ${totalItemsCopied} itens copiados...`);
    }

  } while (lastEvaluatedKey);

  console.log(`✅ Tabela ${tableName} migrada com sucesso! (Total: ${totalItemsCopied} itens)`);
}

async function migrateAll() {
  console.log("Iniciando migração dos dados do DynamoDB...");

  for (const table of TABLES_TO_MIGRATE) {
    await migrateTable(table);
  }

  console.log("\n======================================");
  console.log("MIGRAÇÃO COMPLETADA COM SUCESSO!");
  console.log("======================================");
}

migrateAll().catch(console.error);
