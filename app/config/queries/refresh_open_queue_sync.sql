MERGE INTO sentinel_demo.sentinel.gold_open_queue_sync AS target
USING sentinel_demo.sentinel.gold_open_queue AS source
ON target.payment_id = source.payment_id
WHEN MATCHED THEN UPDATE SET *
WHEN NOT MATCHED THEN INSERT *
WHEN NOT MATCHED BY SOURCE THEN DELETE
