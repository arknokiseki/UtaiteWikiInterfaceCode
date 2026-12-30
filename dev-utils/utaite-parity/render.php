<?php
/**
 * Renders wikitext on the local wiki with templates and modules that aren't saved
 * there. It saves nothing: the new texts are handed to the parser in memory.
 *
 *   php maintenance/run.php /mnt/c/…/render.php --job=JOB.json --out=OUT.json --shard=1/4
 *
 * JOB.json: { "overrides": { title: text }, "pages": [ { "title", "wikitext", "article"? } ],
 *             "repeat": 1, "preview": false }
 * `article` is the full text of the page, for modules that read it.
 */

use MediaWiki\Content\ContentHandler;
use MediaWiki\Extension\Bucket\Bucket;
use MediaWiki\FileRepo\File\File;
use MediaWiki\FileRepo\RepoGroup;
use MediaWiki\Maintenance\Maintenance;
use MediaWiki\MediaWikiServices;
use MediaWiki\Parser\ParserOptions;
use MediaWiki\Revision\MutableRevisionRecord;
use MediaWiki\Revision\SlotRecord;
use MediaWiki\Media\ThumbnailImage;
use MediaWiki\Title\Title;
use MediaWiki\User\User;

/** Every file exists and is the same small picture, so that nothing is fetched from the live wiki. */
class AnyFileRepoGroup extends RepoGroup {
	public function findFile( $title, $options = [] ) {
		$title = $title instanceof Title ? $title : Title::makeTitleSafe( NS_FILE,
			$title instanceof \MediaWiki\Linker\LinkTarget || $title instanceof \MediaWiki\Page\PageReference
				? $title->getDBkey() : (string)$title );
		if ( !$title ) {
			return false;
		}
		return new AnyFile( $title, false );
	}
}

class AnyFile extends File {
	public function getName() {
		return $this->title->getDBkey();
	}

	public function exists() {
		return true;
	}

	public function allowInlineDisplay() {
		return true;
	}

	public function getWidth( $page = 1 ) {
		return 400;
	}

	public function getHeight( $page = 1 ) {
		return 400;
	}

	public function getMimeType() {
		return 'image/png';
	}

	public function getMediaType() {
		return MEDIATYPE_BITMAP;
	}

	public function getUrl() {
		return '/files/' . $this->getName();
	}

	public function getSha1() {
		return '';
	}

	public function getTimestamp() {
		return '20260101000000';
	}

	public function transform( $params, $flags = 0 ) {
		$width = (int)( $params['width'] ?? 400 );
		return new ThumbnailImage( $this, $this->getUrl(), false, [ 'width' => $width, 'height' => $width ] );
	}
}

class RenderInMemory extends Maintenance {
	public function __construct() {
		parent::__construct();
		$this->addOption( 'job', 'Input JSON', true, true );
		$this->addOption( 'out', 'Output JSON', true, true );
		$this->addOption( 'shard', 'Part of the pages, for example 1/4', false, true );
	}

	public function execute() {
		$services = MediaWikiServices::getInstance();
		$services->redefineService( 'RepoGroup', static fn () => new AnyFileRepoGroup(
			[ 'class' => \MediaWiki\FileRepo\LocalRepo::class, 'name' => 'local', 'directory' => '/tmp', 'backend' => 'local-backend' ],
			[], $services->getMainWANObjectCache(), $services->getMimeAnalyzer() ) );
		$job = json_decode( file_get_contents( $this->getOption( 'job' ) ), true );
		[ $part, $parts ] = array_map( 'intval', explode( '/', $this->getOption( 'shard', '1/1' ) ) );
		$overrides = [];
		foreach ( $job['overrides'] as $name => $text ) {
			$overrides[Title::newFromText( $name )->getPrefixedDBkey()] = $text;
		}
		$article = null;
		$out = [];
		$parserFactory = $services->getParserFactory();

		foreach ( $job['pages'] as $i => $page ) {
			if ( $i % $parts !== $part - 1 ) {
				continue;
			}
			$title = Title::newFromText( $page['title'] );
			$article = $page['article'] ?? $page['wikitext'];
			$options = ParserOptions::newFromUser( User::newFromName( '127.0.0.1', false ) );
			$options->setIsPreview( !empty( $job['preview'] ) );
			$before = null;
			$before = $options->setCurrentRevisionRecordCallback(
				static function ( $target, $parser = false ) use ( &$before, $overrides, $title, $article ) {
					$key = Title::newFromLinkTarget( $target )->getPrefixedDBkey();
					$text = $key === $title->getPrefixedDBkey() ? $article : ( $overrides[$key] ?? null );
					if ( $text === null ) {
						return call_user_func( $before, $target, $parser );
					}
					$wanted = Title::newFromLinkTarget( $target );
					$revision = new MutableRevisionRecord( $wanted );
					$revision->setContent( SlotRecord::MAIN, ContentHandler::makeContent( $text, $wanted ) );
					return $revision;
				}
			);
			$ms = [];
			for ( $n = 0; $n < ( $job['repeat'] ?? 1 ); $n++ ) {
				$start = hrtime( true );
				$output = $parserFactory->create()->parse( $page['wikitext'], $title, $options );
				$ms[] = ( hrtime( true ) - $start ) / 1e6;
			}
			$bucket = [];
			foreach ( array_keys( $output->getExtensionData( Bucket::EXTENSION_DATA_KEY ) ?? [] ) as $key ) {
				$put = $output->getExtensionData( Bucket::EXTENSION_DATA_KEY . $key );
				$bucket[] = [ 'bucket' => $put['bucket'], 'data' => $put['data'] ];
			}
			$links = [];
			foreach ( $output->getLinkList( \MediaWiki\Parser\ParserOutputLinkTypes::LOCAL ) as $link ) {
				$links[] = Title::newFromLinkTarget( $link['link'] )->getPrefixedText();
			}
			$properties = $output->getPageProperties();
			unset( $properties['infoboxes'] );
			$out[$page['title']] = [
				'html' => $output->getContentHolderText(),
				'categories' => $output->getCategoryNames(),
				'links' => $links,
				'properties' => $properties,
				'bucket' => $bucket,
				'warnings' => $output->getWarnings(),
				'ms' => $ms,
			];
		}
		file_put_contents( $this->getOption( 'out' ),
			json_encode( $out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE ) );
	}
}

$maintClass = RenderInMemory::class;
return RenderInMemory::class;
