/*
Key Concepts:
  - "Program" = Solana's term for a smart contract (code that runs on-chain).
  - "Account" = Solana stores all data in accounts. To save data, you create an account.
  - "Instruction" = A function call to the program. Users send transactions containing
                    instructions to interact with the program.
  - "PDA (Program Derived Address)" = A special account address derived from seeds.
                    It ensures each user gets exactly one favorites account.
*/

// Import everything we need from the Anchor framework.
// This brings in common types like Context, Account, Program, etc.
use anchor_lang::prelude::*;

/*
declare_id! sets the unique public key (address) of this deployed program on Solana.
This ID is auto-generated when you first build/deploy. It must match the keypair
in target/deploy/favorites-keypair.json. If they don't match, deployment will fail.
*/
declare_id!("3dtsAQu6Gd8cWZ33EM4i1dmtDyXsH8QCGWt1dvwFEwWx");

/*
Every Anchor account has an 8-byte "discriminator" prepended to its data.
The discriminator is a hash of the account struct name - it lets Anchor verify
that the correct account type is being passed to an instruction.
We need this constant to calculate total account size = discriminator + our data.
*/
pub const ANCHOR_DISCRIMINATOR_SIZE: usize = 8;

// #[program] is an Anchor macro that turns this rust module into a Solana program.
// Each public function inside becomes an "instruction" that clients can invoke by sending a transaction.
#[program]
pub mod favorites {
    // Imports everything from the parent scope (the items above this module) so we can use Favorites, SetFavorites, etc. inside here.
    use super::*;

    /*
    INSTRUCTION: set_favorites
    This is the function users call to save their favorites on-chain.
    
    Parameters:
      - context: Contains all the accounts this instruction needs (defined in
                 the SetFavorites struct below). Anchor validates them automatically.
      - rest are usual
    
    Returns: Result<()> — Ok(()) on success, or an Anchor error on failure.
    */
    pub fn set_favorites(
        context: Context<SetFavorites>,
        number: u64,
        color: String,
        hobbies: Vec<String>,
    ) -> Result<()> {
        // msg! logs a message to the Solana transaction logs (visible in explorers/CLI).
        msg!("Greetings from: {}", context.program_id);

        // Get the public key of the user who signed the transaction.
        // context.accounts.user is the Signer account (defined in SetFavorites).
        // .key() returns the Pubkey.
        let user_public_key = context.accounts.user.key();

        /*
        Note: Solana's msg! macro does NOT support Rust's inline format captures like
        msg!("Hello {name}") — that syntax only prints the literal text "{name}"
        without substituting the variable. Use msg!("Hello {}", name) instead.
        */
        // Log the user's favorites to the transaction logs.
        msg!(
            "User {}'s favorite number is {}, favorite color is {}, and hobbies are {:?}",
            user_public_key,
            number,
            color,
            hobbies
        );

        // Save the data into the user's favorites account on-chain.
        // `set_inner` replaces all the data inside the account with a new Favorites struct.
        // After this call, the data is persisted on the Solana blockchain.
        context.accounts.favorites.set_inner(Favorites {
            number,
            color,
            hobbies,
        });

        // Return Ok(()) to indicate the instruction executed successfully.
        // If anything above failed, Anchor would have returned an error automatically.
        Ok(())
    }
}

/*
DATA ACCOUNT — defines the shape of the data stored on-chain
#[account] marks this struct as a Solana account that Anchor can serialize/deserialize.
Anchor will automatically implement (de)serialization using Borsh encoding and add
the 8-byte discriminator for type safety.
*/
#[account]
/*
#[derive(InitSpace)] automatically calculates the space (in bytes) needed to store
this struct on-chain, based on the field types and #[max_len] hints below.
You can then reference Favorites::INIT_SPACE instead of manually counting bytes.
*/
#[derive(InitSpace)]
pub struct Favorites {
    // u64 takes 8 bytes on-chain.
    pub number: u64,

    // Strings are variable-length, so we must specify a max length.
    // #[max_len(50)] means this string can be at most 50 characters.
    // On-chain storage = 4 bytes (length prefix) + 50 bytes (max content) = 54 bytes.
    #[max_len(50)]
    pub color: String,

    // Vec<String> is a list of strings, also variable-length.
    // #[max_len(5, 50)] means: at most 5 strings, each at most 50 characters.
    // On-chain storage = 4 bytes (vec length) + 5 * (4 bytes + 50 bytes) = 274 bytes.
    #[max_len(5, 50)]
    pub hobbies: Vec<String>,
}

/*
ACCOUNTS STRUCT — defines which accounts each instruction requires

Every instruction in Anchor needs a struct decorated with #[derive(Accounts)].
This struct lists all the accounts the instruction will read from or write to.
Anchor uses this to:
  1. Validate that the correct accounts are passed by the client.
  2. Deserialize account data automatically.
  3. Enforce security constraints (e.g., the user must have signed the transaction).

The lifetime 'info tells Rust that these references will live as long as the
underlying Solana AccountInfo objects (which live for the duration of the instruction).
*/
#[derive(Accounts)]
pub struct SetFavorites<'info> {
    /*
    The user who is calling this instruction. They must sign the transaction.
    #[account(mut)] means this account's lamport balance may change (it will pay
    rent for the favorites account if it needs to be created).
    `Signer` enforces that this account actually signed the transaction —
    without a valid signature, the instruction will fail.
    */
    #[account(mut)]
    pub user: Signer<'info>,

    // The account where we store the user's favorites data.
    #[account(
        // init_if_needed: Create this account if it doesn't exist yet.
        // If it already exists, just use the existing one (allows updating favorites).
        init_if_needed,
        // payer = user: The user pays the SOL rent cost to create this account.
        // Solana requires accounts to hold a minimum balance ("rent") to stay alive.
        payer = user,
        // space: Total bytes to allocate for this account.
        // = 8 bytes (Anchor discriminator) + size of Favorites struct fields.
        space = ANCHOR_DISCRIMINATOR_SIZE + Favorites::INIT_SPACE,
        // seeds + bump: This creates a PDA (Program Derived Address).
        // The address is deterministically derived from the seeds:
        //   - b"favorites" (a constant string)
        //   - user.key() (the user's public key)
        // This means each user gets exactly one favorites account, and its address
        // can be computed by anyone who knows the user's public key.
        // The "bump" is a small number Anchor finds to make the address valid.
        seeds = [b"favorites", user.key().as_ref()],
        bump,
    )]
    pub favorites: Account<'info, Favorites>,

    // The System Program is a built-in Solana program that handles creating new accounts
    // and transferring SOL. We need it here because init_if_needed may create an account.
    pub system_program: Program<'info, System>,
}