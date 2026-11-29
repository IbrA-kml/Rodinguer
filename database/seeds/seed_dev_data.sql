-- ============================================================================
-- Seed: Rodi View EPS Development & Hackathon Demo Data
-- Idempotent (safe to re-run with ON CONFLICT DO NOTHING)
-- ============================================================================

INSERT INTO workshops (id, code, name, city, address, phone)
VALUES
    ('11111111-1111-1111-1111-111111111101', 'RODI-LLE-01', 'Rodi Motor Services Lleida - Cap Pont', 'Lleida', 'Av. de les Garrigues 42, 25001 Lleida', '+34 973 20 11 00'),
    ('11111111-1111-1111-1111-111111111102', 'RODI-BCN-01', 'Rodi Motor Services Barcelona - Aragó', 'Barcelona', 'Carrer d''Aragó 512, 08013 Barcelona', '+34 932 45 22 10')
ON CONFLICT (code) DO NOTHING;

-- Demo users matching the 3 Auth0 RBAC roles: admin, mecanico, cliente
INSERT INTO users (id, auth0_sub, email, full_name, role, workshop_id, phone)
VALUES
    ('22222222-2222-2222-2222-222222222201', 'auth0|rodi-admin-001',    'admin@rodiview.dev',    'Laura Soler (Admin Rodi)',    'admin',    '11111111-1111-1111-1111-111111111101', '+34 600 100 001'),
    ('22222222-2222-2222-2222-222222222202', 'auth0|rodi-mecanico-001', 'mecanico@rodiview.dev', 'Marc Vidal (Mecánico Jefe)',  'mecanico', '11111111-1111-1111-1111-111111111101', '+34 600 100 002'),
    ('22222222-2222-2222-2222-222222222203', 'auth0|rodi-cliente-001',  'cliente@rodiview.dev',  'Jordi Puig (Cliente)',        'cliente',  NULL,                                   '+34 600 100 003')
ON CONFLICT (auth0_sub) DO NOTHING;

-- Client Vehicle
INSERT INTO vehicles (id, owner_id, license_plate, vin, make, model, year, vehicle_type, odometer_km)
VALUES
    ('33333333-3333-3333-3333-333333333301', '22222222-2222-2222-2222-222222222203', '4821-MTR', 'VSSZZZKLZPR012345', 'CUPRA', 'Formentor VZ', 2024, 'SUV', 38450)
ON CONFLICT (license_plate) DO NOTHING;

-- Mounted Tires
INSERT INTO tires (id, vehicle_id, position, brand, model, size_text, width_mm, aspect_ratio, construction, rim_inches, load_index, speed_rating, dot_raw, dot_week, dot_year, flags)
VALUES
    ('44444444-4444-4444-4444-444444444401', '33333333-3333-3333-3333-333333333301', 'front_left',  'Michelin', 'Pilot Sport 5', '245/40ZR19 98Y XL', 245, 40, 'ZR', 19.0, 98, 'Y', 'DOT 1A2B 3C4D 1823', 18, 2023, ARRAY['XL']),
    ('44444444-4444-4444-4444-444444444402', '33333333-3333-3333-3333-333333333301', 'front_right', 'Michelin', 'Pilot Sport 5', '245/40ZR19 98Y XL', 245, 40, 'ZR', 19.0, 98, 'Y', 'DOT 1A2B 3C4D 1823', 18, 2023, ARRAY['XL']),
    ('44444444-4444-4444-4444-444444444403', '33333333-3333-3333-3333-333333333301', 'rear_left',   'Michelin', 'Pilot Sport 5', '245/40ZR19 98Y XL', 245, 40, 'ZR', 19.0, 98, 'Y', 'DOT 1A2B 3C4D 1823', 18, 2023, ARRAY['XL']),
    ('44444444-4444-4444-4444-444444444404', '33333333-3333-3333-3333-333333333301', 'rear_right',  'Michelin', 'Pilot Sport 5', '245/40ZR19 98Y XL', 245, 40, 'ZR', 19.0, 98, 'Y', 'DOT 1A2B 3C4D 1823', 18, 2023, ARRAY['XL'])
ON CONFLICT (vehicle_id, position, is_current) DO NOTHING;

-- Work Order
INSERT INTO work_orders (id, order_number, workshop_id, vehicle_id, client_id, mechanic_id, status, notes, ai_summary, scheduled_at)
VALUES
    (
        '55555555-5555-5555-5555-555555555501',
        'WO-2026-0001',
        '11111111-1111-1111-1111-111111111101',
        '33333333-3333-3333-3333-333333333301',
        '22222222-2222-2222-2222-222222222203',
        '22222222-2222-2222-2222-222222222202',
        'waiting_client_approval',
        'Revisión preventiva pre-invierno. Desgaste acelerado en hombro interior delantero izquierdo.',
        'Rodi AI detecta 1.4mm en front_left (crítico < 1.6mm). Se recomienda sustitución del eje delantero.',
        NOW() - INTERVAL '2 hours'
    )
ON CONFLICT (order_number) DO NOTHING;

-- Time-Series Tire Inspections (Hypertable historical + latest readings)
INSERT INTO tire_inspections (
    inspected_at, workshop_id, work_order_id, vehicle_id, tire_id, mechanic_id, position,
    inner_mm, center_mm, outer_mm, tread_method, grooves_detected,
    detected_size, detected_brand, detected_dot, sidewall_confidence,
    requires_review, review_reasons, processing_ms, health_status
)
VALUES
    -- 60 days ago
    (NOW() - INTERVAL '60 days', '11111111-1111-1111-1111-111111111101', '55555555-5555-5555-5555-555555555501', '33333333-3333-3333-3333-333333333301', '44444444-4444-4444-4444-444444444401', '22222222-2222-2222-2222-222222222202', 'front_left',  2.8, 3.2, 3.1, 'manual_gauge', 4, '245/40ZR19 98Y XL', 'Michelin', '1823', 0.94, FALSE, '{}', 310, 'warning'),
    (NOW() - INTERVAL '60 days', '11111111-1111-1111-1111-111111111101', '55555555-5555-5555-5555-555555555501', '33333333-3333-3333-3333-333333333301', '44444444-4444-4444-4444-444444444402', '22222222-2222-2222-2222-222222222202', 'front_right', 3.4, 3.6, 3.5, 'manual_gauge', 4, '245/40ZR19 98Y XL', 'Michelin', '1823', 0.96, FALSE, '{}', 295, 'optimal'),
    -- Latest inspection (today)
    (NOW() - INTERVAL '1 hour',  '11111111-1111-1111-1111-111111111101', '55555555-5555-5555-5555-555555555501', '33333333-3333-3333-3333-333333333301', '44444444-4444-4444-4444-444444444401', '22222222-2222-2222-2222-222222222202', 'front_left',  1.4, 2.1, 2.3, 'calibrated_geometry', 4, '245/40ZR19 98Y XL', 'Michelin', '1823', 0.93, TRUE,  ARRAY['tread_below_legal_limit'], 278, 'critical'),
    (NOW() - INTERVAL '55 minutes', '11111111-1111-1111-1111-111111111101', '55555555-5555-5555-5555-555555555501', '33333333-3333-3333-3333-333333333301', '44444444-4444-4444-4444-444444444402', '22222222-2222-2222-2222-222222222202', 'front_right', 2.4, 2.6, 2.5, 'calibrated_geometry', 4, '245/40ZR19 98Y XL', 'Michelin', '1823', 0.95, FALSE, '{}', 265, 'warning'),
    (NOW() - INTERVAL '50 minutes', '11111111-1111-1111-1111-111111111101', '55555555-5555-5555-5555-555555555501', '33333333-3333-3333-3333-333333333301', '44444444-4444-4444-4444-444444444403', '22222222-2222-2222-2222-222222222202', 'rear_left',   5.2, 5.4, 5.3, 'calibrated_geometry', 4, '245/40ZR19 98Y XL', 'Michelin', '1823', 0.97, FALSE, '{}', 240, 'optimal'),
    (NOW() - INTERVAL '45 minutes', '11111111-1111-1111-1111-111111111101', '55555555-5555-5555-5555-555555555501', '33333333-3333-3333-3333-333333333301', '44444444-4444-4444-4444-444444444404', '22222222-2222-2222-2222-222222222202', 'rear_right',  5.1, 5.3, 5.2, 'calibrated_geometry', 4, '245/40ZR19 98Y XL', 'Michelin', '1823', 0.96, FALSE, '{}', 252, 'optimal');

-- Auth0 Audit Events
INSERT INTO auth_audit_events (occurred_at, user_id, auth0_sub, user_role, event_type, platform, scopes, details)
VALUES
    (NOW() - INTERVAL '3 hours',    '22222222-2222-2222-2222-222222222201', 'auth0|rodi-admin-001',    'admin',    'login_success', 'web',     ARRAY['openid','profile','email','manage:users','read:analytics'], '{"provider":"auth0"}'::jsonb),
    (NOW() - INTERVAL '2 hours',    '22222222-2222-2222-2222-222222222202', 'auth0|rodi-mecanico-001', 'mecanico', 'login_success', 'ios',     ARRAY['openid','profile','email','create:inspections','review:ai_detections'], '{"provider":"auth0"}'::jsonb),
    (NOW() - INTERVAL '30 minutes', '22222222-2222-2222-2222-222222222203', 'auth0|rodi-cliente-001',  'cliente',  'login_success', 'android', ARRAY['openid','profile','email','read:own_vehicles','approve:ai_actions'], '{"provider":"auth0"}'::jsonb);

-- Auth0 AI Agents Telemetry
INSERT INTO ai_agent_telemetry (recorded_at, user_id, auth0_sub, acting_role, agent_name, tool_name, delegated_scopes, requires_ciba, ciba_status, allowed, latency_ms, tokens_used, request_summary)
VALUES
    (NOW() - INTERVAL '25 minutes', '22222222-2222-2222-2222-222222222203', 'auth0|rodi-cliente-001',  'cliente',  'rodi-tire-advisor', 'get_own_tire_health',       ARRAY['read:own_vehicles','read:own_inspections'], FALSE, 'not_required', TRUE, 184, 412, '{"vehicle":"4821-MTR"}'::jsonb),
    (NOW() - INTERVAL '20 minutes', '22222222-2222-2222-2222-222222222203', 'auth0|rodi-cliente-001',  'cliente',  'rodi-tire-advisor', 'approve_tire_replacement',  ARRAY['approve:ai_actions'], TRUE, 'pending', TRUE, 220, 358, '{"order":"WO-2026-0001","axle":"front"}'::jsonb),
    (NOW() - INTERVAL '15 minutes', '22222222-2222-2222-2222-222222222202', 'auth0|rodi-mecanico-001', 'mecanico', 'rodi-tire-advisor', 'analyze_sidewall_telemetry', ARRAY['create:inspections','review:ai_detections'], FALSE, 'not_required', TRUE, 290, 620, '{"workshop":"RODI-LLE-01"}'::jsonb);
