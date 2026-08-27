provider "databricks" {
  host    = var.databricks_host
  profile = var.databricks_profile
}

locals {
  lakebase_database = "projects/${var.lakebase_project_id}/branches/${var.lakebase_branch_id}/databases/${var.lakebase_database_id}"
}

resource "databricks_schema" "cdf_destination" {
  catalog_name = var.target_catalog
  name         = var.target_schema
  comment      = "Reverse CDF history from Sentinel Lakebase workflow tables."
}

resource "databricks_postgres_cdf_config" "workflow" {
  parent          = local.lakebase_database
  cdf_config_id   = "workflow"
  catalog         = var.target_catalog
  schema          = databricks_schema.cdf_destination.name
  postgres_schema = "workflow"
}
