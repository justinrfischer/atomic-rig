# Marketplace Migration Testing Guide

**Date:** January 25, 2026  
**Migration File:** `supabase_marketplace_migration.sql`

---

## Pre-Migration Checklist

- [ ] Backup current Supabase database (just in case)
- [ ] Ensure `update_updated_at_column()` function exists (from previous migrations)
- [ ] Have Supabase Dashboard open: https://supabase.com/dashboard/project/lnxxybtbqvpiugcamoqp/sql

---

## Running the Migration

### Step 1: Execute SQL Migration

1. Open Supabase Dashboard → SQL Editor
2. Click "New Query"
3. Copy entire contents of `supabase_marketplace_migration.sql`
4. Paste into SQL editor
5. Click "Run" (or Cmd/Ctrl+Enter)
6. Wait for success message: "Success. No rows returned"

### Step 2: Verify Tables Created

Go to Table Editor and confirm these tables exist:
- [ ] `marketplace_items`
- [ ] `marketplace_purchases`
- [ ] `creator_accounts`
- [ ] `bit_fingerprints`
- [ ] `purchase_access`

### Step 3: Verify Views Created

In SQL Editor, run:
```sql
SELECT * FROM active_marketplace_items LIMIT 1;
SELECT * FROM pending_approval_items LIMIT 1;
```

Expected: Empty results (no error)

### Step 4: Verify RLS Policies

In SQL Editor, run:
```sql
-- Check policies exist
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual
FROM pg_policies
WHERE tablename IN (
  'marketplace_items', 
  'marketplace_purchases', 
  'creator_accounts', 
  'bit_fingerprints', 
  'purchase_access'
)
ORDER BY tablename, policyname;
```

Expected: Multiple rows showing RLS policies

### Step 5: Verify Triggers

In SQL Editor, run:
```sql
SELECT 
  trigger_name, 
  event_manipulation, 
  event_object_table
FROM information_schema.triggers
WHERE event_object_table IN (
  'marketplace_items',
  'marketplace_purchases',
  'creator_accounts'
)
ORDER BY event_object_table, trigger_name;
```

Expected: See triggers for:
- `update_marketplace_items_updated_at`
- `upgrade_creator_tier`
- `update_item_stats_trigger`
- `update_creator_stats_trigger`

---

## Manual Testing

### Test 1: Create Creator Account

```sql
-- Insert test creator account
INSERT INTO creator_accounts (
  user_id,
  display_name,
  bio,
  stripe_account_id
) VALUES (
  'test_creator_123',
  'Test Creator',
  'I create awesome 3D bits',
  'acct_test123'
);

-- Verify created
SELECT * FROM creator_accounts WHERE user_id = 'test_creator_123';
```

Expected: 1 row with default values (commission_rate = 30.00, creator_tier = 'standard')

### Test 2: Create Marketplace Item

```sql
-- Insert test marketplace item
INSERT INTO marketplace_items (
  item_type,
  creator_id,
  title,
  description,
  price_usd,
  category,
  tags,
  status
) VALUES (
  'bit',
  'test_creator_123',
  'Test Robot Arm',
  'A cool mechanical arm for your avatars',
  5.99,
  'arms',
  ARRAY['robot', 'mechanical'],
  'active'
);

-- Verify created
SELECT * FROM marketplace_items WHERE creator_id = 'test_creator_123';
```

Expected: 1 row with generated UUID, timestamps, default stats

### Test 3: Create Purchase and Verify Triggers

```sql
-- Get the item ID from previous test
-- Replace <ITEM_ID> with actual UUID

INSERT INTO marketplace_purchases (
  item_id,
  buyer_id,
  creator_id,
  price_paid,
  platform_fee,
  creator_payout,
  payment_status
) VALUES (
  '<ITEM_ID>',
  'test_buyer_456',
  'test_creator_123',
  5.99,
  1.80,  -- 30% of 5.99
  4.19,  -- 70% of 5.99
  'completed'
);

-- Verify purchase created
SELECT * FROM marketplace_purchases WHERE buyer_id = 'test_buyer_456';

-- Verify item stats updated (should show purchase_count = 1, total_revenue = 5.99)
SELECT purchase_count, total_revenue 
FROM marketplace_items 
WHERE creator_id = 'test_creator_123';

-- Verify creator stats updated (should show total_sales = 1, pending_payout = 4.19)
SELECT total_sales, total_revenue, pending_payout 
FROM creator_accounts 
WHERE user_id = 'test_creator_123';
```

Expected: 
- Item: `purchase_count = 1`, `total_revenue = 5.99`
- Creator: `total_sales = 1`, `pending_payout = 4.19`

### Test 4: Test Creator Tier Upgrade Trigger

```sql
-- Simulate 10 sales to trigger tier upgrade
UPDATE creator_accounts
SET 
  total_sales = 10,
  total_revenue = 100.00
WHERE user_id = 'test_creator_123';

-- Verify tier upgraded to premium with 25% commission
SELECT creator_tier, commission_rate, auto_approve
FROM creator_accounts
WHERE user_id = 'test_creator_123';
```

Expected: 
- `creator_tier = 'premium'`
- `commission_rate = 25.00`
- `auto_approve = TRUE`

### Test 5: Test Duplicate Purchase Prevention

```sql
-- Try to insert duplicate purchase (should fail)
INSERT INTO marketplace_purchases (
  item_id,
  buyer_id,
  creator_id,
  price_paid,
  platform_fee,
  creator_payout,
  payment_status
) VALUES (
  '<SAME_ITEM_ID>',
  'test_buyer_456',  -- Same buyer
  'test_creator_123',
  5.99,
  1.80,
  4.19,
  'completed'
);
```

Expected: Error - "duplicate key value violates unique constraint"

### Test 6: Clean Up Test Data

```sql
-- Delete test data
DELETE FROM marketplace_purchases WHERE buyer_id = 'test_buyer_456';
DELETE FROM marketplace_items WHERE creator_id = 'test_creator_123';
DELETE FROM creator_accounts WHERE user_id = 'test_creator_123';
```

---

## RLS Testing (Important!)

These tests verify users can only see what they should.

### Setup Test User Session

In SQL Editor, you can't easily test RLS with `auth.uid()`. Instead, we'll verify policies exist and test via API once built.

For now, verify policy definitions:

```sql
-- List all RLS policies
SELECT 
  schemaname,
  tablename,
  policyname,
  permissive,
  cmd
FROM pg_policies
WHERE tablename LIKE 'marketplace_%' OR tablename IN ('creator_accounts', 'bit_fingerprints', 'purchase_access')
ORDER BY tablename, policyname;
```

Expected: See policies like:
- "Anyone can view active marketplace items"
- "Buyers can view their purchases"
- "Creators can view their sales"
- etc.

---

## Troubleshooting

### Issue: Function `update_updated_at_column()` does not exist

**Solution:** This function should exist from `supabase_schema.sql`. Run this:

```sql
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
```

### Issue: Auth policies not working

**Solution:** Ensure RLS is enabled:

```sql
ALTER TABLE marketplace_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE marketplace_purchases ENABLE ROW LEVEL SECURITY;
-- etc.
```

### Issue: Trigger not firing

**Solution:** Check trigger exists and is enabled:

```sql
SELECT * FROM pg_trigger 
WHERE tgname LIKE '%marketplace%' OR tgname LIKE '%creator%';
```

---

## Success Criteria

✅ **All 5 tables created**  
✅ **All indexes created**  
✅ **All RLS policies active**  
✅ **All triggers working**  
✅ **Test inserts successful**  
✅ **Stats update automatically**  
✅ **Tier upgrade trigger works**  
✅ **Duplicate purchase prevention works**

---

## Next Steps After Migration

1. ✅ Database migration complete
2. ⏭️ Create TypeScript types for new tables
3. ⏭️ Build API routes (Days 3-5)
4. ⏭️ Test API endpoints

---

## Migration Status

- [ ] SQL executed successfully
- [ ] Tables verified
- [ ] Views verified
- [ ] RLS policies verified
- [ ] Triggers verified
- [ ] Manual tests passed
- [ ] Test data cleaned up
- [ ] Ready for API development

**Migration completed by:** _________________  
**Date:** _________________  
**Notes:** _________________
