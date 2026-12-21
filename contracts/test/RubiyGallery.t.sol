// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {RubiyGallery} from "../src/RubiyGallery.sol";

contract RubiyGalleryTest is Test {
    RubiyGallery g;
    uint256 signerKey = 0xA11CE;
    address signer;
    address owner = address(0x0123);
    address buyer = address(0xB0B);

    bytes32 constant DOMAIN_TYPEHASH = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    function setUp() public {
        signer = vm.addr(signerKey);
        g = new RubiyGallery(unicode"Rubiy · Alte Meister", "RBY1", "https://rubiy.de/nft/alte-meister/", "https://rubiy.de/nft/alte-meister/contract.json", signer, owner);
    }

    function voucher(uint256 key, address to, uint256 id, bytes32 order, uint256 deadline) internal view returns (bytes memory) {
        bytes32 domain = keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("Rubiy Gallery"), keccak256("1"), block.chainid, address(g)));
        bytes32 structHash = keccak256(abi.encode(g.CLAIM_TYPEHASH(), to, id, order, deadline));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
        return abi.encodePacked(r, s, v);
    }

    function test_claimMintsOneEdition() public {
        bytes32 order = keccak256("RB-261221-ABCDEF/0/0");
        uint256 deadline = block.timestamp + 1 days;
        vm.prank(buyer);
        g.claim(buyer, 7, order, deadline, voucher(signerKey, buyer, 7, order, deadline));
        assertEq(g.balanceOf(buyer, 7), 1);
        assertEq(g.totalSupply(7), 1);
        assertTrue(g.claimed(order));
    }

    function test_anyoneMaySubmitButTokenGoesToVoucherWallet() public {
        bytes32 order = keccak256("o2");
        uint256 deadline = block.timestamp + 1 days;
        bytes memory sig = voucher(signerKey, buyer, 3, order, deadline);
        vm.prank(address(0xDEAD));
        g.claim(buyer, 3, order, deadline, sig);
        assertEq(g.balanceOf(buyer, 3), 1);
        assertEq(g.balanceOf(address(0xDEAD), 3), 0);
    }

    function test_voucherCannotBeReused() public {
        bytes32 order = keccak256("o3");
        uint256 deadline = block.timestamp + 1 days;
        bytes memory sig = voucher(signerKey, buyer, 1, order, deadline);
        g.claim(buyer, 1, order, deadline, sig);
        vm.expectRevert(RubiyGallery.AlreadyClaimed.selector);
        g.claim(buyer, 1, order, deadline, sig);
    }

    function test_rejectsWrongSignerChangedFieldsAndExpiry() public {
        bytes32 order = keccak256("o4");
        uint256 deadline = block.timestamp + 1 days;
        bytes memory bad = voucher(0xBAD, buyer, 1, order, deadline);
        bytes memory sig = voucher(signerKey, buyer, 1, order, deadline);
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.claim(buyer, 1, order, deadline, bad);
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.claim(address(0xBEEF), 1, order, deadline, sig);
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.claim(buyer, 2, order, deadline, sig);
        vm.warp(deadline + 1);
        vm.expectRevert(RubiyGallery.Expired.selector);
        g.claim(buyer, 1, order, deadline, sig);
    }

    function test_maxSupplyIsTenThousand() public {
        assertEq(g.MAX_SUPPLY(), 10_000);
        // storage slot 13 = totalSupply (forge inspect RubiyGallery storageLayout)
        vm.store(address(g), keccak256(abi.encode(uint256(9), uint256(13))), bytes32(uint256(9_999)));
        assertEq(g.totalSupply(9), 9_999);
        uint256 deadline = block.timestamp + 1 days;
        bytes memory last = voucher(signerKey, buyer, 9, keccak256("last"), deadline);
        bytes memory over = voucher(signerKey, buyer, 9, keccak256("over"), deadline);
        g.claim(buyer, 9, keccak256("last"), deadline, last);
        assertEq(g.totalSupply(9), 10_000);
        vm.expectRevert(RubiyGallery.SoldOut.selector);
        g.claim(buyer, 9, keccak256("over"), deadline, over);
    }

    function test_royaltyIsTenPercentToOwnerAndRateCannotChange() public {
        (address r, uint256 amount) = g.royaltyInfo(5, 1 ether);
        assertEq(r, owner);
        assertEq(amount, 0.1 ether);
        vm.prank(owner);
        g.setRoyaltyReceiver(address(0x5555));
        (r, amount) = g.royaltyInfo(5, 1 ether);
        assertEq(r, address(0x5555));
        assertEq(amount, 0.1 ether);
    }

    function test_onlyOwnerAdmin() public {
        vm.expectRevert();
        g.setSigner(address(0x1));
        vm.expectRevert();
        g.setRoyaltyReceiver(address(0x1));
        vm.expectRevert();
        g.setURIs("a", "b");
        vm.prank(owner);
        g.setURIs("https://x/", "https://x/c.json");
        assertEq(g.uri(12), "https://x/12.json");
        assertEq(g.contractURI(), "https://x/c.json");
    }

    function test_metadataAndInterfaces() public view {
        assertEq(g.uri(1), "https://rubiy.de/nft/alte-meister/1.json");
        assertEq(g.name(), unicode"Rubiy · Alte Meister");
        assertEq(g.symbol(), "RBY1");
        assertTrue(g.supportsInterface(0xd9b67a26)); // ERC-1155
        assertTrue(g.supportsInterface(0x2a55205a)); // ERC-2981
        assertTrue(g.supportsInterface(0x01ffc9a7)); // ERC-165
    }

    function test_tokenZeroRejected() public {
        uint256 deadline = block.timestamp + 1 days;
        bytes32 order = keccak256("zero");
        bytes memory sig = voucher(signerKey, buyer, 0, order, deadline);
        vm.expectRevert(RubiyGallery.BadToken.selector);
        g.claim(buyer, 0, order, deadline, sig);
    }
}
