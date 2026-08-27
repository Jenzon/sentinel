output "cdf_config_name" {
  description = "Lakebase reverse-CDF resource path."
  value       = databricks_postgres_cdf_config.workflow.name
}

output "cdf_destination" {
  description = "Unity Catalog schema receiving workflow history tables."
  value       = "${var.target_catalog}.${var.target_schema}"
}
