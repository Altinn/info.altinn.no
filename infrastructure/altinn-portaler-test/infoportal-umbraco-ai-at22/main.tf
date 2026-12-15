# The Foundry account was created outside Terraform, so it is read here,
# not managed. This stack only grants the Umbraco managed identity keyless
# access to it, replacing the API key (altinn-platform#4587).
data "azurerm_cognitive_account" "foundry" {
  name                = var.foundry_account_name
  resource_group_name = var.foundry_resource_group_name
}

resource "azurerm_role_assignment" "umbraco_openai_user" {
  count = var.umbraco_sp_object_id != "" ? 1 : 0

  scope                            = data.azurerm_cognitive_account.foundry.id
  role_definition_name             = "Cognitive Services OpenAI User"
  principal_id                     = var.umbraco_sp_object_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}
