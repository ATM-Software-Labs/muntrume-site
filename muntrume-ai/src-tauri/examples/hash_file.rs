//! cargo run --example hash_file -- <file>  -> prints "<setupHash>\n<canonical>"
fn main() {
    let path = std::env::args().nth(1).expect("usage: hash_file <file>");
    let buf = std::fs::read(&path).expect("read file");
    let parsed = mmt_sync_sto::parse_sto(&buf);
    println!("{}", parsed.setup_hash);
    print!("{}", mmt_sync_sto::sto_parser::canonical_string(&parsed.params));
}
