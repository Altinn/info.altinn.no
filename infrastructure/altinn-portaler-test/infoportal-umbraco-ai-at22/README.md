# infoportal-umbraco-ai-at22

Gives the Umbraco managed identity in AT22 keyless access to the OpenAI models in the Microsoft Foundry account `infoportal-umbraco-ai-test`, so Umbraco AI no longer needs an API key ([altinn-platform#4587](https://github.com/Altinn/altinn-platform/issues/4587)).

## What this creates

- RBAC role assignment granting **Cognitive Services OpenAI User** on the Foundry account to the Umbraco managed identity (set `umbraco_sp_object_id` to enable)

The Foundry account itself is not managed here; it is read with a data source.

## Configuring Umbraco

Umbraco authenticates with `DefaultAzureCredential` (AKS Workload Identity) and the token scope `https://cognitiveservices.azure.com/.default` instead of an API key. The endpoint is in the Terraform output `foundry_endpoint`.

A new role assignment can take a few minutes to take effect, so a 401/403 right after apply is expected.

Once keyless access is verified, key auth can be disabled on the Foundry account (`disableLocalAuth`).

## Deploying

Non-sensitive values are configured in `terraform.tfvars`. Run:

```
terraform init
terraform plan
terraform apply
```
