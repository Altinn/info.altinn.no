output "foundry_account_id" {
  description = "Resource ID of the Foundry account"
  value       = data.azurerm_cognitive_account.foundry.id
}

output "foundry_endpoint" {
  description = "Endpoint Umbraco should call with DefaultAzureCredential"
  value       = data.azurerm_cognitive_account.foundry.endpoint
}
