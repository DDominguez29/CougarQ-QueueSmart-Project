ALTER TABLE notifications
    DROP CONSTRAINT notifications_type_valid,
    ADD CONSTRAINT notifications_type_valid
        CHECK (type IN ('joined', 'near_turn', 'in_service', 'service_completed', 'removed'));
