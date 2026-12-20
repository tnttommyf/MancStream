import Foundation

struct Source: Identifiable, Codable, Equatable {
    enum Kind: String, Codable, Hashable { case link, provider, file, direct }
    var id = UUID()
    var name: String
    var kind: Kind
    var address: String
    var username = ""
    var password = ""
    var allowHTTP = false
}
