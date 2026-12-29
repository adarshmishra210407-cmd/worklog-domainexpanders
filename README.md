# WorkLog — DomainExpanders Workspace

DomainExpanders ke liye live-sync daily work update portal powered by **Supabase**, jisme:
- **Naya Member** login screen par **`New Member`** par click karke apna **Full Name, Role/Team, Mobile Number, Date of Birth (DOB), Gmail/Email, aur Password** daal kar request bhejta hai.
- **Admin** login karke **Pending Member Approvals** mein uski details dekh kar **`Approve`** ya **`Reject`** karta hai.
- **Approve** hote hi member usi exact Email & Password se turant login kar sakta hai (password kabhi plaintext mein store nahi hota — Supabase Auth bcrypt hash karta hai aur approval se pehle account locked/banned rehta hai).

## One-Time Setup (Existing Database Par Safe!)
Project: `jpxnexlmkftzpjysrkvf`

1. **Migration SQL run karo** (existing data / admin safe rahega!):
   - Open: `https://supabase.com/dashboard/project/jpxnexlmkftzpjysrkvf/sql/new`
   - [supabase/migration_member_approval.sql](supabase/migration_member_approval.sql) paste karke **Run** karo.
   *(Bilkul naye database ke liye [supabase/schema.sql](supabase/schema.sql) run karo.)*
2. **2 Edge Functions deploy karo** (Supabase Dashboard → **Edge Functions → Deploy a new function → Via Editor**):
   - Function 1: naam **`member-request`** → [supabase/functions/member-request/index.ts](supabase/functions/member-request/index.ts) paste → **Deploy**.
   - Function 2: naam **`admin-manage-user`** → [supabase/functions/admin-manage-user/index.ts](supabase/functions/admin-manage-user/index.ts) paste → **Deploy** *(agar pehle deploy kar chuke ho toh update karke redeploy karo)*.
3. **Public Signup OFF rakho**:
   - **Authentication → Sign In / Providers → User Signups** → **"Allow new users to sign up"** ko **OFF** hi rakho (taaki koi direct bypass na kar sake; `member-request` Edge Function server-side handle karega).

## Local Run
```bash
python3 -m http.server 8080 --bind 127.0.0.1
```
Open: **`http://127.0.0.1:8080`**
