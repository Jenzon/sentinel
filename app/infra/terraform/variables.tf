variable "databricks_host" {
  description = "Databricks workspace URL. Prefer TF_VAR_databricks_host."
  type        = string
}

variable "databricks_profile" {
  description = "Optional local CLI profile. Do not set in CI."
  type        = string
  default     = null
}

variable "lakebase_project_id" {
  description = "Existing Lakebase Autoscaling project ID."
  type        = string
}

variable "lakebase_branch_id" {
  description = "Lakebase branch containing the native workflow schema."
  type        = string
  default     = "development"
}

variable "lakebase_database_id" {
  description = "Lakebase database resource ID."
  type        = string
  default     = "databricks-postgres"
}

variable "target_catalog" {
  description = "External-storage-backed Unity Catalog destination catalog."
  type        = string
  default     = "serverless_sandbox_dg1q8h_catalog"
}

variable "target_schema" {
  description = "Dedicated Unity Catalog destination schema for reverse CDF."
  type        = string
  default     = "sentinel_app_cdf"
}
