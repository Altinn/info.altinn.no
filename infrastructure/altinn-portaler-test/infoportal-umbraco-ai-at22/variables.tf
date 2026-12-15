variable "foundry_resource_group_name" {
  description = "Resource group that holds the Microsoft Foundry account used by Umbraco AI."
  type        = string
}

variable "foundry_account_name" {
  description = "Name of the Microsoft Foundry (Cognitive Services) account used by Umbraco AI."
  type        = string
}

variable "umbraco_sp_object_id" {
  description = "Object ID of the Umbraco managed identity that calls the OpenAI models in the Foundry account. Leave empty to skip the role assignment."
  type        = string
  default     = ""
}
